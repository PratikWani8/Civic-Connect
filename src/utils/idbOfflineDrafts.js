import { createStore, entries, set, del } from 'idb-keyval'
import { compressImage } from './imageCompression'
import { generateDraftId } from './offlineReceipt'

const QUEUE_CHANGE_EVENT = 'civic-offline-queue-changed'
const IDB_DRAFT_STORE = createStore('civic-connect-idb-drafts', 'pending-drafts')

/**
 * Compresses an image File/Blob client-side before storing in IndexedDB.
 */
export function compressImageForOffline(file, { maxWidth = 1280, quality = 0.78 } = {}) {
  return compressImage(file, { maxWidth, quality, defaultFilename: 'offline-evidence.jpg' })
}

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
  const localId = existing?.localId || payload.localId || generateDraftId(now)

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
  const allEntries = await entries(IDB_DRAFT_STORE)
  return allEntries
    .map(([, value]) => value)
    .filter((item) => item && (!userId || item.userId === userId))
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
}

export async function removeOfflineDraftWithIdb(localId) {
  if (!localId) return
  await del(localId, IDB_DRAFT_STORE)

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGE_EVENT))
  }
}
