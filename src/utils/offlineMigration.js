import { getOfflineDraftsWithIdb, removeOfflineDraftWithIdb } from './idbOfflineDrafts'
import { getPendingComplaints, removeOfflineComplaint } from './offlineQueue'
import { persistSubmission } from './offlineSyncQueue'

// Called under the sync lock. Source deletion must follow destination tx.oncomplete.
export async function migrateOfflineSubmissions(uid) {
  if (!uid) return []
  const errors = []
  for (const [read, remove] of [
    [getOfflineDraftsWithIdb, removeOfflineDraftWithIdb],
    [getPendingComplaints, removeOfflineComplaint],
  ]) {
    try {
      for (const item of await read(uid, true)) {
        if (item.isDraft === true || item.recordType === 'draft') continue
        if (item.userId !== uid || !item.localId) continue
        try {
          await persistSubmission(item)
          await remove(item.localId)
        } catch (error) {
          errors.push(error)
        }
      }
    } catch (error) {
      errors.push(error)
    }
  }
  return errors
}
