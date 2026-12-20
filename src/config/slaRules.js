import { Timestamp } from 'firebase/firestore'

/**
 * Static SLA configuration map for all 8 civic complaint categories,
 * mapping each category to its target resolution window in hours.
 */
export const SLA_CATEGORY_RULES = Object.freeze({
  'Potholes & Road Damage': { targetHours: 168, department: 'Roads' },
  'Streetlight Issues': { targetHours: 24, department: 'Electricity' },
  'Water Leakage': { targetHours: 24, department: 'Water' },
  'Garbage & Sanitation': { targetHours: 48, department: 'Sanitation' },
  'Noise Pollution': { targetHours: 24, department: 'Public Safety' },
  'Illegal Construction': { targetHours: 48, department: 'Public Safety' },
  'Traffic Issues': { targetHours: 24, department: 'Public Safety' },
  Other: { targetHours: 48, department: 'Sanitation' },
})

export const DEFAULT_SLA_TARGET_HOURS = 48

const NORMALIZED_RULES = Object.entries(SLA_CATEGORY_RULES).reduce((acc, [key, rule]) => {
  acc[key.toLowerCase()] = rule
  return acc
}, {})

export function getSlaRuleForCategory(category, department = '') {
  if (category && typeof category === 'string') {
    const matched = NORMALIZED_RULES[category.trim().toLowerCase()]
    if (matched) return matched
  }
  return {
    targetHours: DEFAULT_SLA_TARGET_HOURS,
    department: department || 'General Municipal Operations',
  }
}

export function getSlaHoursForCategory(category, department = '') {
  return getSlaRuleForCategory(category, department).targetHours
}

/**
 * Computes the Firestore Timestamp `slaDeadline` at ticket creation.
 */
export function computeSlaDeadlineTimestamp(category, department = '', createdAt = new Date()) {
  const hours = getSlaHoursForCategory(category, department)
  const baseDate = createdAt instanceof Date ? createdAt : new Date(createdAt)
  const deadlineDate = new Date(baseDate.getTime() + hours * 3600000)
  return Timestamp.fromDate(deadlineDate)
}

function toMillis(ts) {
  if (!ts) return null
  if (typeof ts?.toDate === 'function') return ts.toDate().getTime()
  if (ts instanceof Date) return ts.getTime()
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000
  const parsed = new Date(ts).getTime()
  return Number.isNaN(parsed) ? null : parsed
}

/**
 * Formats a compact client-side SLA countdown label (e.g. "Due in 4h" / "Overdue by 2d").
 */
export function formatCompactSlaCountdown(complaint, nowMs = Date.now()) {
  if (!complaint) return null
  const status = String(complaint.status || '').toLowerCase()
  if (status === 'resolved' || status === 'rejected' || status === 'merged - duplicate') {
    return null
  }

  let deadlineMs =
    toMillis(complaint.effectiveSlaDeadline) ||
    toMillis(complaint.slaDeadline)

  if (!deadlineMs) {
    const createdMs = toMillis(complaint.createdAt)
    if (!createdMs) return null
    deadlineMs = createdMs + getSlaHoursForCategory(complaint.category, complaint.department) * 3600000
  }

  const diffMs = deadlineMs - nowMs
  const absHours = Math.max(1, Math.round(Math.abs(diffMs) / 3600000))
  const labelUnit = absHours >= 24 ? `${Math.round(absHours / 24)}d` : `${absHours}h`

  if (diffMs < 0) {
    return {
      overdue: true,
      text: `Overdue by ${labelUnit}`,
      diffMs,
    }
  }

  return {
    overdue: false,
    text: `Due in ${labelUnit}`,
    diffMs,
  }
}
