import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  where,
} from 'firebase/firestore'
import { db } from './services'
import { addComplaintEventToBatch } from './complaintEvents'
import { addNotificationToBatch } from './notifications'

const HOUR_MS = 60 * 60 * 1000

export const SLA_MATRIX_HOURS = {
  Critical: { L1: 2, L2: 6, L3: 12 },
  High: { L1: 6, L2: 24, L3: 48 },
  Medium: { L1: 24, L2: 48, L3: 72 },
  Low: { L1: 48, L2: 96, L3: 144 },
}

export const TIER_RANK = {
  L0: 0,
  L1: 1,
  L2: 2,
  L3: 3,
}

export const TIER_RECIPIENT_ROLE = {
  L1: 'officer',
  L2: 'department_head',
  L3: 'municipal_commissioner',
}

export const TIER_LABEL = {
  L0: 'Within SLA',
  L1: 'L1 Officer',
  L2: 'L2 Department Head',
  L3: 'L3 Municipal Commissioner',
}

const TERMINAL_STATUSES = new Set(['Resolved', 'Rejected', 'Closed'])

export function normalizeTimestampMs(value) {
  if (!value) return null
  if (typeof value === 'number') return value
  if (value instanceof Date) return value.getTime()
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.toDate === 'function') return value.toDate().getTime()
  return null
}

export function getSlaWindowsMs(severity = 'Medium') {
  const config = SLA_MATRIX_HOURS[severity] || SLA_MATRIX_HOURS.Medium
  return {
    L1: config.L1 * HOUR_MS,
    L2: config.L2 * HOUR_MS,
    L3: config.L3 * HOUR_MS,
  }
}

export function buildEscalationKey(issueId, targetTier, cycle = 0) {
  return `${issueId}_cycle_${cycle}_tier_${targetTier}`
}

export function computeEscalationTier(complaint, nowMs = Date.now()) {
  if (!complaint || TERMINAL_STATUSES.has(complaint.status)) {
    return 'L0'
  }
  const createdMs = normalizeTimestampMs(complaint.createdAt)
  if (createdMs === null) return 'L0'

  const elapsedMs = nowMs - createdMs
  const windows = getSlaWindowsMs(complaint.severity)

  if (elapsedMs >= windows.L3) return 'L3'
  if (elapsedMs >= windows.L2) return 'L2'
  if (elapsedMs >= windows.L1) return 'L1'
  return 'L0'
}

export function computeSlaStatus(complaint, nowMs = Date.now()) {
  const createdMs = normalizeTimestampMs(complaint?.createdAt)
  const windows = getSlaWindowsMs(complaint?.severity)
  const computedTier = computeEscalationTier(complaint, nowMs)
  const currentTier = complaint?.escalationTier || 'L0'
  const effectiveTier =
    TIER_RANK[computedTier] > TIER_RANK[currentTier] ? computedTier : currentTier

  if (createdMs === null || TERMINAL_STATUSES.has(complaint?.status)) {
    return {
      effectiveTier: 'L0',
      isBreached: false,
      isAtRisk: false,
      nextDeadlineMs: null,
      overdueMs: 0,
      remainingMs: null,
    }
  }

  const elapsedMs = nowMs - createdMs
  const l1DeadlineMs = createdMs + windows.L1
  const isBreached = elapsedMs >= windows.L1 || TIER_RANK[effectiveTier] >= 1
  const remainingMs = l1DeadlineMs - nowMs
  const isAtRisk = !isBreached && remainingMs > 0 && remainingMs <= windows.L1 * 0.25

  return {
    effectiveTier,
    isBreached,
    isAtRisk,
    nextDeadlineMs: l1DeadlineMs,
    overdueMs: Math.max(0, nowMs - l1DeadlineMs),
    remainingMs: Math.max(0, remainingMs),
  }
}

export async function escalateSingleComplaint(issueId, nowMs = Date.now(), actorUid = 'system') {
  const issueRef = doc(db, 'issues', issueId)

  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(issueRef)
    if (!snap.exists()) {
      return { escalated: false, reason: 'missing' }
    }

    const complaint = snap.data()
    if (TERMINAL_STATUSES.has(complaint.status)) {
      return { escalated: false, reason: 'terminal_status' }
    }

    const currentTier = complaint.escalationTier || 'L0'
    const targetTier = computeEscalationTier(complaint, nowMs)

    if (TIER_RANK[targetTier] <= TIER_RANK[currentTier]) {
      return { escalated: false, reason: 'no_tier_increase', tier: currentTier }
    }

    const cycle = complaint.reopenCount || 0
    const escalationKey = buildEscalationKey(issueId, targetTier, cycle)
    const existingKeys = Array.isArray(complaint.escalationKeys) ? complaint.escalationKeys : []

    if (existingKeys.includes(escalationKey)) {
      return { escalated: false, reason: 'already_processed', tier: currentTier }
    }

    transaction.update(issueRef, {
      escalationTier: targetTier,
      escalatedAt: nowMs,
      escalationKeys: [...existingKeys, escalationKey],
    })

    addComplaintEventToBatch(
      transaction,
      {
        issueId,
        type: 'sla_escalation',
        actorUid,
        fromTier: currentTier,
        toTier: targetTier,
        severity: complaint.severity || 'Medium',
        escalationKey,
        details: `Escalated from ${currentTier} to ${targetTier} (${TIER_LABEL[targetTier]}) due to SLA breach`,
      },
      escalationKey
    )

    addNotificationToBatch(
      transaction,
      {
        recipientUid: targetTier === 'L1' ? complaint.assignedOfficerUid || null : null,
        recipientRole: TIER_RECIPIENT_ROLE[targetTier],
        senderUid: actorUid,
        issueId,
        type: 'sla_breach',
        title: `SLA Breach (${targetTier}): ${complaint.title || issueId}`,
        message: `Complaint ${complaint.complaintId || issueId} breached ${complaint.severity || 'Medium'} SLA and escalated to ${TIER_LABEL[targetTier]}.`,
      },
      escalationKey
    )

    return {
      escalated: true,
      issueId,
      fromTier: currentTier,
      toTier: targetTier,
      escalationKey,
    }
  })
}

export async function evaluateAndEscalateComplaints(nowMs = Date.now(), actorUid = 'system') {
  const activeQuery = query(
    collection(db, 'issues'),
    where('status', 'in', ['Pending', 'In Progress', 'Reopened'])
  )
  const snapshot = await getDocs(activeQuery)
  const results = []

  for (const docSnap of snapshot.docs) {
    const res = await escalateSingleComplaint(docSnap.id, nowMs, actorUid)
    if (res.escalated) results.push(res)
  }

  return results
}