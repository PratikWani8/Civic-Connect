import {
  collection,
  doc,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './services'
import {
  HANDOVER_STATUSES,
  buildHandoverRecord,
  canTransitionHandover,
  validateHandoverInput,
} from '@/utils/shiftHandover'

const COLLECTION = 'shiftHandovers'

export async function createShiftHandover(input, customDb = db) {
  const validation = validateHandoverInput(input)
  if (!validation.valid) {
    throw new Error(validation.error)
  }

  const record = buildHandoverRecord(input)
  const ref = await addDoc(collection(customDb, COLLECTION), {
    ...record,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return { id: ref.id, ...record }
}

export async function respondToShiftHandover(
  handoverId,
  decision,
  { actorUid, actorName = '', note = '', reassignToOfficerId = '', reassignToOfficerName = '' } = {},
  customDb = db
) {
  if (!handoverId) throw new Error('Handover ID is required.')

  return runTransaction(customDb, async (transaction) => {
    const handoverRef = doc(customDb, COLLECTION, handoverId)
    const snap = await transaction.get(handoverRef)
    if (!snap.exists()) {
      throw new Error('Handover record not found.')
    }

    const current = snap.data()
    if (!canTransitionHandover(current.status, decision)) {
      const conflict = new Error(`Handover already ${current.status}.`)
      conflict.code = 'HANDOVER_CONFLICT'
      throw conflict
    }

    const nextOwnerId =
      decision === HANDOVER_STATUSES.REASSIGNED && reassignToOfficerId
        ? reassignToOfficerId
        : current.receivingOfficerId
    const nextOwnerName =
      decision === HANDOVER_STATUSES.REASSIGNED && reassignToOfficerName
        ? reassignToOfficerName
        : current.receivingOfficerName

    transaction.update(handoverRef, {
      status: decision,
      resolvedBy: actorUid || null,
      resolvedByName: actorName,
      resolutionNote: String(note || '').trim(),
      receivingOfficerId: nextOwnerId,
      receivingOfficerName: nextOwnerName,
      version: (Number(current.version) || 1) + 1,
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })

    if (decision === HANDOVER_STATUSES.ACCEPTED || decision === HANDOVER_STATUSES.REASSIGNED) {
      for (const workOrderId of current.workOrderIds || []) {
        transaction.update(doc(customDb, 'workOrders', workOrderId), {
          assignedCrewId: nextOwnerId,
          assignedCrewName: nextOwnerName,
          lastHandoverId: handoverId,
          updatedAt: serverTimestamp(),
        })
      }
    }

    return { id: handoverId, status: decision, assignedCrewId: nextOwnerId }
  })
}

export function subscribeShiftHandovers(onData, onError, customDb = db) {
  const q = query(collection(customDb, COLLECTION), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}
