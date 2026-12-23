import {
  doc,
  getDoc,
  onSnapshot,
  increment,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './services'

const ACTIVE_STATUS_SET = new Set(['Pending', 'In Progress', 'Reopened', 'Pending Verification', 'Disputed'])

function sanitizeStatKey(value, fallback = 'Other') {
  const clean = String(value || fallback)
    .trim()
    .replace(/[.~*/[\]]/g, '_')
  return clean || fallback
}

function getStatusCounterField(status) {
  switch (status) {
    case 'Pending':
    case 'Reopened':
      return 'pendingCount'
    case 'In Progress':
    case 'Pending Verification':
    case 'Disputed':
      return 'inProgressCount'
    case 'Resolved':
      return 'resolvedCount'
    case 'Rejected':
      return 'rejectedCount'
    case 'Merged - Duplicate':
      return 'mergedCount'
    default:
      return null
  }
}

/**
 * Atomically increments `stats/global` counters inside a Firestore transaction or WriteBatch
 * when a new complaint is created.
 */
export function stageGlobalStatsCreate(writer, complaint = {}, customDb = db, issueId) {
  if (!writer) return
  const statsRef = doc(customDb, 'stats', 'global')
  const categoryKey = sanitizeStatKey(complaint.category, 'Other')
  const status = complaint.status || 'Pending'
  const statusField = getStatusCounterField(status) || 'pendingCount'

  const payload = {
    totalCount: increment(1),
    [statusField]: increment(1),
    ...(ACTIVE_STATUS_SET.has(status) ? { activeCount: increment(1) } : {}),
    categories: { [categoryKey]: increment(1) },
    ...(issueId ? { lastCreatedIssueId: issueId } : {}),
    updatedAt: serverTimestamp(),
  }

  if (complaint.department) {
    const deptKey = sanitizeStatKey(complaint.department, 'Unassigned')
    payload[`departments.${deptKey}.total`] = increment(1)
  }

  writer.set(statsRef, payload, { merge: true })
}

/**
 * Atomically updates `stats/global` counters inside a Firestore transaction or WriteBatch
 * when a complaint transitions between statuses or departments.
 */
export function stageGlobalStatsTransition(
  writer,
  { prevStatus, nextStatus, category = null, prevDepartment = null, nextDepartment = null, slaBreached = false } = {},
  customDb = db
) {
  if (!writer) return
  const statsRef = doc(customDb, 'stats', 'global')
  const updates = {
    updatedAt: serverTimestamp(),
  }

  let hasChanges = false

  if (prevStatus && nextStatus && prevStatus !== nextStatus) {
    const prevField = getStatusCounterField(prevStatus)
    const nextField = getStatusCounterField(nextStatus)

    if (prevField && prevField !== nextField) {
      updates[prevField] = increment(-1)
      hasChanges = true
    }
    if (nextField && prevField !== nextField) {
      updates[nextField] = increment(1)
      hasChanges = true
    }

    const wasActive = ACTIVE_STATUS_SET.has(prevStatus)
    const isNowActive = ACTIVE_STATUS_SET.has(nextStatus)
    if (wasActive && !isNowActive) {
      updates.activeCount = increment(-1)
      hasChanges = true
    } else if (!wasActive && isNowActive) {
      updates.activeCount = increment(1)
      hasChanges = true
    }

    const targetDept = nextDepartment || prevDepartment
    if (targetDept) {
      const deptKey = sanitizeStatKey(targetDept, 'Unassigned')
      if (nextStatus === 'Resolved' && prevStatus !== 'Resolved') {
        updates[`departments.${deptKey}.resolved`] = increment(1)
        if (!slaBreached) {
          updates[`departments.${deptKey}.slaOnTime`] = increment(1)
        }
        hasChanges = true
      } else if (prevStatus === 'Resolved' && nextStatus !== 'Resolved') {
        updates[`departments.${deptKey}.resolved`] = increment(-1)
        hasChanges = true
      }
    }
  }

  if (nextDepartment && nextDepartment !== prevDepartment) {
    const nextDeptKey = sanitizeStatKey(nextDepartment, 'Unassigned')
    updates[`departments.${nextDeptKey}.total`] = increment(1)
    hasChanges = true
  }

  if (category && !prevStatus && nextStatus) {
    const catKey = sanitizeStatKey(category, 'Other')
    updates[`categories.${catKey}`] = increment(1)
    hasChanges = true
  }

  if (hasChanges) {
    writer.set(statsRef, updates, { merge: true })
  }
}

/**
 * Fetches the aggregated `stats/global` document in a single Firestore read.
 */
export async function fetchGlobalStats(customDb = db) {
  const snap = await getDoc(doc(customDb, 'stats', 'global'))
  return snap.exists() ? snap.data() : null
}

/**
 * Subscribes to the aggregated `stats/global` document in real time (1 document read).
 */
export function subscribeGlobalStats(onData, onError, customDb = db) {
  return onSnapshot(
    doc(customDb, 'stats', 'global'),
    (snap) => {
      onData(snap.exists() ? snap.data() : null)
    },
    onError
  )
}
