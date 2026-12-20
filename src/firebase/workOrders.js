import {
  collection,
  doc,
  addDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { db } from './services'
import { buildComplaintEvent } from './complaintEvents'
import { addNotificationToBatch } from './notifications'

export const WORK_ORDER_STATUSES = Object.freeze([
  'Draft',
  'Dispatched',
  'In Progress',
  'Completed',
])

export const FIELD_PROGRESS_STATES = Object.freeze([
  'En Route',
  'On-Site',
  'Work In Progress',
])

/**
 * Creates and optionally dispatches a Work Order document in Firestore `workOrders`.
 */
export async function createWorkOrder(workOrderData, actorUid = null, customDb = db) {
  const payload = {
    wardId: workOrderData.wardId || 'WARD-01',
    wardName: workOrderData.wardName || workOrderData.wardId || 'Ward',
    department: workOrderData.department || 'General Municipal Operations',
    assignedCrewId: workOrderData.assignedCrewId || '',
    assignedCrewName: workOrderData.assignedCrewName || '',
    ticketIds: Array.isArray(workOrderData.ticketIds) ? workOrderData.ticketIds : [],
    stops: Array.isArray(workOrderData.stops) ? workOrderData.stops : [],
    status: workOrderData.assignedCrewId ? 'Dispatched' : (workOrderData.status || 'Draft'),
    fieldProgressStatus: workOrderData.fieldProgressStatus || 'En Route',
    scheduledDate: workOrderData.scheduledDate || new Date().toISOString().slice(0, 10),
    createdBy: actorUid || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  const ref = await addDoc(collection(customDb, 'workOrders'), payload)

  // If dispatched immediately to a crew, assign the clustered tickets to that officer
  if (payload.assignedCrewId && payload.ticketIds.length > 0) {
    try {
      const batch = writeBatch(customDb)
      const now = serverTimestamp()
      for (const issueId of payload.ticketIds) {
        const issueRef = doc(customDb, 'issues', issueId)
        batch.update(issueRef, {
          assignedOfficerId: payload.assignedCrewId,
          assignedOfficerUid: payload.assignedCrewId,
          workOrderId: ref.id,
          department: payload.department,
          status: 'In Progress',
          updatedAt: now,
        })
      }
      await batch.commit()
    } catch (err) {
      console.warn('Partial issue assignment during work order creation:', err?.message || err)
    }
  }

  return { id: ref.id, ...payload }
}

/**
 * Subscribes to all work orders ordered by creation time descending.
 */
export function subscribeWorkOrders(onData, onError, customDb = db) {
  const q = query(collection(customDb, 'workOrders'), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}

/**
 * Subscribes to work orders assigned to a specific field officer/crew.
 */
export function subscribeOfficerWorkOrders(crewId, onData, onError, customDb = db) {
  if (!crewId) {
    onData([])
    return () => {}
  }
  const q = query(collection(customDb, 'workOrders'), where('assignedCrewId', '==', crewId))
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      items.sort((a, b) => {
        const tA = a.createdAt?.toMillis?.() || 0
        const tB = b.createdAt?.toMillis?.() || 0
        return tB - tA
      })
      onData(items)
    },
    onError
  )
}

/**
 * Subscribes to a single work order document by ID.
 */
export function subscribeWorkOrderById(workOrderId, onData, onError, customDb = db) {
  if (!workOrderId) return () => {}
  return onSnapshot(
    doc(customDb, 'workOrders', workOrderId),
    (snap) => {
      onData(snap.exists() ? { id: snap.id, ...snap.data() } : null)
    },
    onError
  )
}

/**
 * One-tap field officer status toggle ("En Route", "On-Site", "Work In Progress")
 * and checklist persistence.
 */
export async function updateWorkOrderFieldStatus(workOrderId, updates = {}, customDb = db) {
  if (!workOrderId) throw new Error('workOrderId is required')
  const ref = doc(customDb, 'workOrders', workOrderId)

  const payload = {
    updatedAt: serverTimestamp(),
  }

  if (updates.fieldProgressStatus) {
    payload.fieldProgressStatus = updates.fieldProgressStatus
    if (
      updates.fieldProgressStatus === 'On-Site' ||
      updates.fieldProgressStatus === 'Work In Progress'
    ) {
      payload.status = 'In Progress'
    }
  }
  if (updates.status) payload.status = updates.status
  if (Array.isArray(updates.stops)) payload.stops = updates.stops

  await updateDoc(ref, payload)
}

/**
 * Batch-completes a work order: uploads/attaches resolution proof photo and
 * marks all selected clustered tickets as Resolved (or Pending Verification) in a single atomic batch.
 */
export async function completeWorkOrderBatch({
  workOrderId,
  ticketIds = [],
  officerUser,
  resolutionNotes = '',
  resolutionProof = null,
  workOrderStops = [],
}, customDb = db) {
  if (!workOrderId) throw new Error('workOrderId is required')
  if (!Array.isArray(ticketIds) || ticketIds.length === 0) {
    throw new Error('Select at least one ticket to resolve in batch')
  }
  if (!resolutionProof?.downloadUrl) {
    throw new Error('A resolution proof photo is required before completing the work order')
  }

  const batch = writeBatch(customDb)
  const now = serverTimestamp()
  const cleanNotes = String(resolutionNotes || '').trim() || 'Resolved via batch work order completion.'

  for (const issueId of ticketIds) {
    const issueRef = doc(customDb, 'issues', issueId)
    batch.update(issueRef, {
      status: 'Resolved',
      resolutionNotes: cleanNotes,
      resolutionProof: {
        ...resolutionProof,
        uploadedBy: officerUser?.uid || 'officer',
      },
      resolutionPhotos: [resolutionProof.downloadUrl],
      resolvedBy: officerUser?.uid || 'officer',
      resolvedAt: now,
      updatedAt: now,
      workOrderId,
    })

    const eventRef = doc(collection(customDb, `issues/${issueId}/events`))
    batch.set(
      eventRef,
      buildComplaintEvent({
        actorUid: officerUser?.uid || 'officer',
        action: 'Resolved via Work Order batch completion',
        previousStatus: 'In Progress',
        newStatus: 'Resolved',
        remarks: cleanNotes,
      })
    )
  }

  const workOrderRef = doc(customDb, 'workOrders', workOrderId)
  batch.update(workOrderRef, {
    status: 'Completed',
    fieldProgressStatus: 'Completed',
    resolutionNotes: cleanNotes,
    resolutionProof,
    completedBy: officerUser?.uid || 'officer',
    completedAt: now,
    updatedAt: now,
    stops: workOrderStops.map((s) =>
      ticketIds.includes(s.issueId) ? { ...s, status: 'Resolved', checked: true } : s
    ),
  })

  addNotificationToBatch(
    batch,
    {
      recipientRole: 'admin',
      senderUid: officerUser?.uid || 'officer',
      issueId: workOrderId,
      type: 'work_order_completed',
      title: 'Work Order Completed',
      message: `Work Order completed with ${ticketIds.length} ticket(s) resolved.`,
    },
    customDb
  )

  await batch.commit()
  return { success: true, resolvedCount: ticketIds.length }
}
