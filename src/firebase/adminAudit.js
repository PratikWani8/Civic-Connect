import {
  addDoc,
  collection,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './services'

export async function logAdminAudit({
  complaintId,
  actorId,
  actionType,
  previousValue = null,
  newValue = null,
  remarks = '',
}) {
  if (!complaintId || !actorId || !actionType) {
    throw new Error('Complaint ID, administrator ID and action type are required')
  }

  return addDoc(collection(db, 'issues', complaintId, 'adminAudit'), {
    complaintId,
    actorId,
    actorRole: 'admin',
    actionType,
    previousValue,
    newValue,
    remarks,
    timestamp: serverTimestamp(),
  })
}

export function subscribeToAdminAudit(complaintId, onChange, onError) {
  if (!complaintId) return () => {}

  return onSnapshot(
    collection(db, 'issues', complaintId, 'adminAudit'),
    snapshot => {
      const entries = (snapshot?.docs || []).map(item => ({
        id: item.id,
        ...item.data(),
      }))

      entries.sort((a, b) => {
        const getTime = value => {
          if (value?.toMillis) return value.toMillis()
          if (value instanceof Date) return value.getTime()
          return 0
        }

        return getTime(b.timestamp) - getTime(a.timestamp)
      })

      onChange(entries)
    },
    onError
  )
}
