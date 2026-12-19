import { doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from './services'
import { addComplaintEventToBatch } from './complaintEvents'
import { addNotificationToBatch } from './notifications'
import { dispatchWorkerWithOtp } from './workerOtpDispatch'

export const FIRESTORE_MAX_OPS_PER_TRANSACTION = 500
export const ESTIMATED_OPS_PER_COMPLAINT = 4 // 1 read (get) + 1 update + 1 audit event write + 1 notification write
export const SAFE_TRANSACTION_OP_BUDGET = 450
export const BATCH_CHUNK_SIZE = 100 // At most 100 * 4 = 400 operations, leaving 100-op safety margin under Firestore 500 limit

/**
 * Normalizes an array or map of complaints into an id-indexed object
 */
export function normalizeComplaintsMap(complaints) {
  if (!complaints) return {}
  if (Array.isArray(complaints)) {
    return Object.fromEntries(complaints.map((c) => [c.id, c]))
  }
  return complaints
}

/**
 * Checks expected statuses and commits each chunk with its events and notices.
 * Results are accumulated only after a transaction finishes, including retries.
 */
export async function bulkUpdateComplaintsStatus({
  complaintIds = [],
  complaints = [],
  newStatus,
  actorUid = null,
  remarks = '',
  customDb = db,
}) {
  if (!complaintIds || complaintIds.length === 0) {
    return { success: true, count: 0 }
  }
  if (!newStatus) {
    throw new Error('New status is required for bulk status update')
  }

  const complaintMap = normalizeComplaintsMap(complaints)
  const ids = [...new Set(complaintIds)]
  const expectedStatuses = new Map(ids.map(id => [id, complaintMap[id]?.status]))
  const result = { success: true, count: 0, conflictIds: [], failedIds: [], unchangedIds: [] }

  for (let i = 0; i < ids.length; i += BATCH_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + BATCH_CHUNK_SIZE)
    try {
      const committed = await runTransaction(customDb, async transaction => {
        const refs = chunk.map(id => doc(customDb, 'issues', id))
        // Firestore requires every read to precede the first staged write.
        const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)))
        const updatedIds = []
        const conflictIds = []
        const unchangedIds = []

        for (const [index, id] of chunk.entries()) {
          const complaint = snapshots[index].data()
          const expectedStatus = expectedStatuses.get(id)
          if (!complaint || !expectedStatus || complaint.status !== expectedStatus) {
            conflictIds.push(id)
            continue
          }
          if (complaint.status === newStatus) {
            unchangedIds.push(id)
            continue
          }

          const updateData = { status: newStatus, updatedAt: serverTimestamp() }
          if (newStatus === 'Resolved') updateData.resolvedAt = serverTimestamp()
          transaction.update(refs[index], updateData)
          addComplaintEventToBatch(transaction, id, {
            actorUid,
            action: 'Status changed',
            previousStatus: complaint.status,
            newStatus,
            remarks: remarks || `Bulk status update to ${newStatus}`,
          }, customDb)
          if (complaint.reportedBy) {
            addNotificationToBatch(transaction, {
              recipientUid: complaint.reportedBy,
              recipientRole: 'citizen',
              senderUid: actorUid,
              issueId: complaint.complaintId || id,
              type: 'status_update',
              title: 'Complaint Status Updated',
              message: `Your complaint status has been updated to "${newStatus}".`,
            }, customDb)
          }
          updatedIds.push(id)
        }
        return { updatedIds, conflictIds, unchangedIds }
      })
      result.count += committed.updatedIds.length
      result.conflictIds.push(...committed.conflictIds)
      result.unchangedIds.push(...committed.unchangedIds)
    } catch (error) {
      console.error('Bulk status transaction failed:', error)
      result.failedIds.push(...chunk)
    }
  }

  result.success = result.conflictIds.length === 0 && result.failedIds.length === 0
  return result
}

/**
 * Bulk reassigns the department of multiple complaints atomically with audit events
 */
export async function bulkAssignComplaintsDepartment({
  complaintIds = [],
  complaints = [],
  newDepartment,
  actorUid = null,
  remarks = '',
  customDb = db,
}) {
  if (!complaintIds || complaintIds.length === 0) {
    return { success: true, count: 0, conflictIds: [], failedIds: [], unchangedIds: [] }
  }
  if (!newDepartment) {
    throw new Error('New department is required for bulk department reassignment')
  }

  const complaintMap = normalizeComplaintsMap(complaints)
  const ids = [...new Set(complaintIds)]
  const result = { success: true, count: 0, conflictIds: [], failedIds: [], unchangedIds: [] }

  for (let i = 0; i < ids.length; i += BATCH_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + BATCH_CHUNK_SIZE)
    try {
      const committed = await runTransaction(customDb, async transaction => {
        const refs = chunk.map(id => doc(customDb, 'issues', id))
        const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)))
        const updatedIds = []
        const conflictIds = []
        const unchangedIds = []
        const failedIds = []

        for (const [index, id] of chunk.entries()) {
          const snapshot = snapshots[index]
          const complaint = snapshot?.data?.() || complaintMap[id]
          if (!complaint) {
            failedIds.push(id)
            continue
          }

          // State machine invariants: cannot reassign department for terminal complaints
          if (complaint.status === 'Merged - Duplicate' || complaint.status === 'Rejected') {
            conflictIds.push(id)
            continue
          }

          if (complaint.department === newDepartment) {
            unchangedIds.push(id)
            continue
          }

          const updateData = {
            department: newDepartment,
            updatedAt: serverTimestamp(),
          }
          transaction.update(refs[index], updateData)

          // Atomic audit event creation in sub-collection issues/{id}/events
          addComplaintEventToBatch(
            transaction,
            id,
            {
              actorUid,
              action: 'Department assigned',
              previousStatus: complaint.status || null,
              newStatus: complaint.status || null,
              remarks: remarks || `Bulk department reassignment to ${newDepartment}`,
            },
            customDb
          )

          // Citizen in-app notification
          if (complaint.reportedBy) {
            addNotificationToBatch(
              transaction,
              {
                recipientUid: complaint.reportedBy,
                recipientRole: 'citizen',
                senderUid: actorUid,
                issueId: complaint.complaintId || id,
                type: 'department_assigned',
                title: 'Department Assigned',
                message: `Your complaint has been assigned to the ${newDepartment} department.`,
              },
              customDb
            )
          }

          updatedIds.push(id)
        }

        return { updatedIds, conflictIds, unchangedIds, failedIds }
      })

      result.count += committed.updatedIds.length
      result.conflictIds.push(...committed.conflictIds)
      result.unchangedIds.push(...committed.unchangedIds)
      result.failedIds.push(...committed.failedIds)
    } catch (error) {
      console.error('Bulk department transaction failed:', error)
      result.failedIds.push(...chunk)
    }
  }

  result.success = result.conflictIds.length === 0 && result.failedIds.length === 0
  return result
}

/**
 * Generic dispatcher for bulk complaint actions
 */

export async function bulkUpdateComplaintsPriority({
  complaintIds = [], complaints = [], newPriority,
  actorUid = null, remarks = '', customDb = db,
}) {
  if (!['Low', 'Medium', 'High', 'Critical'].includes(newPriority)) {
    throw new Error('Valid priority is required');
  }

  const ids = [...new Set(complaintIds)];
  const complaintMap = normalizeComplaintsMap(complaints);
  const result = {
    success: true, count: 0, conflictIds: [], failedIds: [], unchangedIds: [],
  };

  for (let i = 0; i < ids.length; i += BATCH_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + BATCH_CHUNK_SIZE);

    try {
      const committed = await runTransaction(customDb, async transaction => {
        const refs = chunk.map(id => doc(customDb, 'issues', id));
        const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
        const updatedIds = [];
        const conflictIds = [];
        const failedIds = [];
        const unchangedIds = [];

        for (let index = 0; index < chunk.length; index++) {
          const id = chunk[index];
          const complaint = snapshots[index]?.data?.() || complaintMap[id];

          if (!complaint) {
            failedIds.push(id);
            continue;
          }
          if (['Rejected', 'Merged - Duplicate'].includes(complaint.status)) {
            conflictIds.push(id);
            continue;
          }
          if (complaint.priority === newPriority) {
            unchangedIds.push(id);
            continue;
          }

          transaction.update(refs[index], {
            priority: newPriority,
            updatedAt: serverTimestamp(),
          });

          addComplaintEventToBatch(transaction, id, {
            actorUid,
            action: 'Priority updated',
            previousStatus: complaint.status || null,
            newStatus: complaint.status || null,
            remarks: remarks || `Bulk priority update to ${newPriority}`,
          }, customDb);

          if (complaint.reportedBy) {
            addNotificationToBatch(transaction, {
              recipientUid: complaint.reportedBy,
              recipientRole: 'citizen',
              senderUid: actorUid,
              issueId: complaint.complaintId || id,
              type: 'priority_update',
              title: 'Complaint Priority Updated',
              message: `Your complaint priority has been updated to ${newPriority}.`,
            }, customDb);
          }

          updatedIds.push(id);
        }

        return { updatedIds, conflictIds, failedIds, unchangedIds };
      });

      result.count += committed.updatedIds.length;
      result.conflictIds.push(...committed.conflictIds);
      result.failedIds.push(...committed.failedIds);
      result.unchangedIds.push(...committed.unchangedIds);
    } catch (error) {
      console.error('Bulk priority transaction failed:', error);
      result.failedIds.push(...chunk);
    }
  }

  result.success = result.conflictIds.length === 0 && result.failedIds.length === 0;
  return result;
}

export async function bulkDispatchComplaintsWorker({
  complaintIds = [], workerName, workerPhone,
  actorUid = null, customDb = db, origin,
}) {
  if (!String(workerName || '').trim()) throw new Error('Worker name is required');
  if (!String(workerPhone || '').trim()) throw new Error('Worker phone number is required');

  const ids = [...new Set(complaintIds)];
  const results = await Promise.allSettled(ids.map(ticketId =>
    dispatchWorkerWithOtp({
      ticketId,
      workerName: String(workerName).trim(),
      workerPhone: String(workerPhone).trim(),
      adminUid: actorUid,
      origin,
    }, customDb)
  ));

  const successfulIds = [];
  const failedIds = [];

  results.forEach((item, index) => {
    if (item.status === 'fulfilled') successfulIds.push(ids[index]);
    else failedIds.push(ids[index]);
  });

  return {
    success: failedIds.length === 0,
    count: successfulIds.length,
    successfulIds,
    conflictIds: [],
    failedIds,
    unchangedIds: [],
  };
}

export async function executeBulkComplaintAction({
  actionType,
  value,
  complaintIds = [],
  complaints = [],
  actorUid = null,
  remarks = '',
  customDb = db,
}) {
  if (actionType === 'status') {
    return bulkUpdateComplaintsStatus({
      complaintIds,
      complaints,
      newStatus: value,
      actorUid,
      remarks,
      customDb,
    })
  }

  if (actionType === 'department') {
    return bulkAssignComplaintsDepartment({
      complaintIds,
      complaints,
      newDepartment: value,
      actorUid,
      remarks,
      customDb,
    })
  }


  if (actionType === 'priority') {
    return bulkUpdateComplaintsPriority({
      complaintIds, complaints, newPriority: value, actorUid, remarks, customDb,
    })
  }

  if (actionType === 'worker') {
    return bulkDispatchComplaintsWorker({
      complaintIds,
      workerName: value?.workerName,
      workerPhone: value?.workerPhone,
      actorUid,
      customDb,
    })
  }

  throw new Error(`Unsupported bulk action type: "${actionType}"`)
}

