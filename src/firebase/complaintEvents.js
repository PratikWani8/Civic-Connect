import { collection, doc, serverTimestamp } from 'firebase/firestore'
import { db } from './services'

function buildComplaintEvent({
  issueId,
  type,
  actorUid = 'system',
  fromTier = null,
  toTier = null,
  severity = null,
  escalationKey = null,
  details = '',
}) {
  return {
    issueId,
    type,
    actorUid,
    fromTier,
    toTier,
    severity,
    escalationKey,
    details,
    createdAt: serverTimestamp(),
  }
}

export function addComplaintEventToBatch(batch, fields, eventId = null) {
  const ref = eventId
    ? doc(db, 'complaintEvents', eventId)
    : doc(collection(db, 'complaintEvents'))
  batch.set(ref, buildComplaintEvent(fields))
}