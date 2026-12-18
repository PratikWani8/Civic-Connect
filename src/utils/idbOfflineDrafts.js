import { createStore, entries, set, del } from 'idb-keyval'
import { syncOfflineComplaint } from '@/firebase/offlineComplaintSync'

const IDB_DRAFT_STORE = createStore('civic-connect-idb-drafts', 'pending-drafts')
const QUEUE_CHANGE_EVENT = 'civic-offline-queue-changed'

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

function generateLocalReceiptId(now = new Date()) {
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  const token =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase()
      : Math.random().toString(16).slice(2, 6).toUpperCase()
  return `OFF-${yyyy}${mm}${dd}-${token}`
}

/**
 * Stores a pending complaint payload (with compressed image Blob and GPS coordinates)
 * in IndexedDB via `idb-keyval` when offline.
 */
export async function saveOfflineDraftWithIdb(payload) {
  const now = new Date()
  const localId =
    payload.localId ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `idb-${Date.now()}-${Math.random().toString(16).slice(2)}`)

  const compressedPhoto = payload.photoFile
    ? await compressImageForOffline(payload.photoFile)
    : (payload.photoBlob || null)

  const record = {
    ...payload,
    localId,
    localReceiptId: payload.localReceiptId || generateLocalReceiptId(now),
    photoBlob: compressedPhoto,
    photoFile: compressedPhoto,
    photoName: compressedPhoto?.name || payload.photoName || null,
    photoType: compressedPhoto?.type || payload.photoType || null,
    latitude: payload.latitude ?? null,
    longitude: payload.longitude ?? null,
    createdAt: now.toISOString(),
  }

  await set(localId, record, IDB_DRAFT_STORE)

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGE_EVENT))
  }

  return record
}

/**
 * Retrieves pending offline drafts from `idb-keyval` in FIFO order.
 */
/**
 * Saves or updates an incomplete complaint draft.
 */
export async function saveComplaintDraft(payload) {
  if (!payload?.userId) {
    throw new Error('A signed-in user is required to save a complaint draft.')
  }

  const existing = payload.localId
    ? (await getOfflineDraftsWithIdb(payload.userId)).find(
        (item) => item.localId === payload.localId &&
          (item.isDraft === true || item.recordType === 'draft')
      )
    : null

  const now = new Date()
  const localId = existing?.localId || payload.localId ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `draft-${Date.now()}-${Math.random().toString(16).slice(2)}`)

  const photo = payload.photoFile
    ? await compressImageForOffline(payload.photoFile)
    : (payload.photoBlob ?? existing?.photoBlob ?? null)

  const record = {
    ...existing,
    ...payload,
    localId,
    recordType: 'draft',
    isDraft: true,
    photoBlob: photo,
    photoFile: photo,
    photoName: photo?.name || payload.photoName || null,
    photoType: photo?.type || payload.photoType || null,
    voiceNote: payload.voiceNote
      ? { ...payload.voiceNote, blob: payload.voiceNote.blob || null }
      : (payload.voiceNote === null ? null : existing?.voiceNote || null),
    createdAt: existing?.createdAt || now.toISOString(),
    updatedAt: now.toISOString(),
  }

  await set(localId, record, IDB_DRAFT_STORE)

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGE_EVENT))
  }

  return record
}

/**
 * Returns only incomplete saved complaint drafts.
 */
export async function getSavedComplaintDrafts(userId = null) {
  const records = await getOfflineDraftsWithIdb(userId)
  return records.filter((item) => item.isDraft === true || item.recordType === 'draft')
}

export async function getOfflineDraftsWithIdb(userId = null) {
  try {
    const allEntries = await entries(IDB_DRAFT_STORE)
    return allEntries
      .map(([, value]) => value)
      .filter((item) => item && (!userId || item.userId === userId))
      .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
  } catch {
    return []
  }
}

export async function removeOfflineDraftWithIdb(localId) {
  if (!localId) return
  await del(localId, IDB_DRAFT_STORE)

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGE_EVENT))
  }
}

/**
 * Sequentially executes the atomic CMP-YYYY-XXXX counter transaction for each
 * pending offline draft in `idb-keyval`.
 */
export async function processOfflineDraftQueue(session) {
  if (!session?.uid || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { syncedCount: 0, syncedReceipts: [] }
  }

  // Incomplete drafts must never be automatically submitted.
  const pending = (await getOfflineDraftsWithIdb(session.uid)).filter(
    (item) => item.isDraft !== true && item.recordType !== 'draft'
  )
  const syncedReceipts = []

  for (const draft of pending) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) break
    try {
      await syncOfflineComplaint(draft, session)
      await removeOfflineDraftWithIdb(draft.localId)
      syncedReceipts.push(draft.localReceiptId || draft.localId)
    } catch (err) {
      console.error('Failed to sync idb-keyval offline draft:', draft.localId, err)
    }
  }

  return {
    syncedCount: syncedReceipts.length,
    syncedReceipts,
  }
}
