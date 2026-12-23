import {
  collection,
  doc,
  addDoc,
  updateDoc,
  onSnapshot,
  query,
  orderBy,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './services'
import {
  buildMaintenanceIdempotencyKey,
  computeNextDueDate,
} from '@/utils/preventiveMaintenance'

const SCHEDULES_COLLECTION = 'maintenanceSchedules'

export async function createMaintenanceSchedule(input, actorUid, customDb = db) {
  if (!input?.assetId) throw new Error('Asset is required for a maintenance schedule.')
  const intervalDays = Math.max(1, Number(input.intervalDays) || 90)
  const nextDueDate = input.nextDueDate || computeNextDueDate(input.lastMaintenanceDate, intervalDays)

  const payload = {
    assetId: input.assetId,
    assetName: input.assetName || '',
    category: input.category || '',
    department: input.department || '',
    wardId: input.wardId || '',
    intervalDays,
    nextDueDate,
    priority: input.priority || 'Medium',
    notes: String(input.notes || '').trim(),
    active: input.active !== false,
    createdBy: actorUid || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  const ref = await addDoc(collection(customDb, SCHEDULES_COLLECTION), payload)
  return { id: ref.id, ...payload }
}

export async function toggleMaintenanceSchedule(scheduleId, active, actorUid, customDb = db) {
  await updateDoc(doc(customDb, SCHEDULES_COLLECTION, scheduleId), {
    active: Boolean(active),
    updatedBy: actorUid || null,
    updatedAt: serverTimestamp(),
  })
}

export async function generateMaintenanceWorkOrder(schedule, actorUid, customDb = db) {
  if (!schedule?.id || !schedule?.nextDueDate) {
    throw new Error('Valid schedule with a due date is required.')
  }

  const idempotencyKey = buildMaintenanceIdempotencyKey(schedule.id, schedule.nextDueDate)
  const workOrderRef = doc(customDb, 'workOrders', idempotencyKey)

  return runTransaction(customDb, async (transaction) => {
    const existing = await transaction.get(workOrderRef)
    if (existing.exists()) {
      return { id: workOrderRef.id, duplicate: true, ...existing.data() }
    }

    const payload = {
      type: 'preventive_maintenance',
      maintenanceScheduleId: schedule.id,
      idempotencyKey,
      assetId: schedule.assetId,
      assetName: schedule.assetName || '',
      wardId: schedule.wardId || 'WARD-01',
      wardName: schedule.wardId || 'Ward',
      department: schedule.department || 'Preventive Maintenance',
      priority: schedule.priority || 'Medium',
      ticketIds: [],
      stops: [],
      status: 'Draft',
      scheduledDate: schedule.nextDueDate,
      notes: schedule.notes || `Scheduled maintenance for ${schedule.assetName || schedule.assetId}`,
      createdBy: actorUid || null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }

    transaction.set(workOrderRef, payload)
    const nextDue = computeNextDueDate(schedule.nextDueDate, schedule.intervalDays || 90)
    transaction.update(doc(customDb, SCHEDULES_COLLECTION, schedule.id), {
      lastGeneratedAt: serverTimestamp(),
      nextDueDate: nextDue,
      updatedAt: serverTimestamp(),
    })

    return { id: workOrderRef.id, duplicate: false, ...payload }
  })
}

export function subscribeMaintenanceSchedules(onData, onError, customDb = db) {
  const q = query(collection(customDb, SCHEDULES_COLLECTION), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}
