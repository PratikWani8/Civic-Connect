import { collection, addDoc, doc, serverTimestamp } from 'firebase/firestore'
import { db } from './services'

function buildNotification({
  recipientUid = null,
  recipientRole,
  senderUid,
  issueId,
  type,
  title,
  message,
}) {
  return {
    recipientUid,
    recipientRole,
    senderUid,
    issueId,
    type,
    title,
    message,
    read: false,
    createdAt: serverTimestamp(),
  }
}

export async function createNotification(fields) {
  await addDoc(collection(db, 'notifications'), buildNotification(fields))
}

// Queues the notification on an existing writeBatch or transaction so it commits atomically.
export function addNotificationToBatch(batch, fields, notificationId = null) {
  const ref = notificationId
    ? doc(db, 'notifications', notificationId)
    : doc(collection(db, 'notifications'))
  batch.set(ref, buildNotification(fields))
}
