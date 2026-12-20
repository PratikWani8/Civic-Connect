import { createStore, entries, del } from 'idb-keyval'

const IDB_DRAFT_STORE = createStore('civic-connect-idb-drafts', 'pending-drafts')

/**
 * Compresses an image File/Blob client-side before storing in IndexedDB.
 */
export async function compressImageForOffline(file, { maxWidth = 1280, quality = 0.78 } = {}) {
  if (!file || typeof document === 'undefined' || typeof Image === 'undefined') {
    return file
  }

  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(file)
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file)
              return
            }
            resolve(
              new File([blob], file.name || 'offline-evidence.jpg', {
                type: 'image/jpeg',
              })
            )
          },
          'image/jpeg',
          quality
        )
      }
      img.onerror = () => resolve(file)
      img.src = reader.result
    }
    reader.onerror = () => resolve(file)
    reader.readAsDataURL(file)
  })
}

export async function getOfflineDraftsWithIdb(userId = null) {
  const allEntries = await entries(IDB_DRAFT_STORE)
  return allEntries
    .map(([, value]) => value)
    .filter((item) => item && (!userId || item.userId === userId))
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
}

export async function removeOfflineDraftWithIdb(localId) {
  if (!localId) return
  await del(localId, IDB_DRAFT_STORE)
}
