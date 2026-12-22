import { getSlaDurationHours, isSlaBreached, parseTimestamp } from './sla'

export const STANDARD_DEPARTMENTS = [
  'Roads',
  'Sanitation',
  'Electricity',
  'Water',
  'Public Safety',
]

const STANDARD_DEPT_LOOKUP = new Map(
  STANDARD_DEPARTMENTS.map((dept) => [dept.toLowerCase(), dept])
)

/**
 * Safely divides numerator by denominator, returning null when denominator <= 0.
 *
 * @param {number} numerator
 * @param {number} denominator
 * @returns {number | null}
 */
export function safeDivide(numerator, denominator) {
  if (
    typeof numerator !== 'number' ||
    typeof denominator !== 'number' ||
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator <= 0
  ) {
    return null
  }
  return numerator / denominator
}

/**
 * Normalizes a department name, returning null for unassigned/empty values.
 *
 * @param {string} department
 * @returns {string | null}
 */
export function normalizeAssignedDepartment(department) {
  if (typeof department !== 'string') return null
  const trimmed = department.trim()
  if (!trimmed || trimmed.toLowerCase() === 'unassigned') return null
  return STANDARD_DEPT_LOOKUP.get(trimmed.toLowerCase()) || trimmed
}

/**
 * Maps SLA compliance % to a semantic visual tone.
 *
 * @param {number | null} slaComplianceRate
 * @returns {'good' | 'warning' | 'critical' | 'neutral'}
 */
export function getSlaComplianceTone(slaComplianceRate) {
  if (typeof slaComplianceRate !== 'number' || !Number.isFinite(slaComplianceRate)) {
    return 'neutral'
  }
  if (slaComplianceRate >= 85) return 'good'
  if (slaComplianceRate >= 65) return 'warning'
  return 'critical'
}

/**
 * Maps overdue backlog count to a semantic visual tone.
 *
 * @param {number} overdueBacklog
 * @returns {'good' | 'warning' | 'critical'}
 */
export function getBacklogTone(overdueBacklog) {
  if (typeof overdueBacklog !== 'number' || overdueBacklog <= 0) return 'good'
  if (overdueBacklog <= 2) return 'warning'
  return 'critical'
}

/**
 * Maps average resolution turnaround (hours) against department SLA target.
 *
 * @param {number | null} avgResolutionHours
 * @param {number} slaTargetHours
 * @returns {'good' | 'warning' | 'critical' | 'neutral'}
 */
export function getTurnaroundTone(avgResolutionHours, slaTargetHours) {
  if (
    typeof avgResolutionHours !== 'number' ||
    !Number.isFinite(avgResolutionHours) ||
    typeof slaTargetHours !== 'number' ||
    slaTargetHours <= 0
  ) {
    return 'neutral'
  }
  if (avgResolutionHours <= slaTargetHours * 0.75) return 'good'
  if (avgResolutionHours <= slaTargetHours) return 'warning'
  return 'critical'
}

function isComplaintSlaCompliant(complaint, nowMs) {
  const statusLower = (complaint.status || '').toLowerCase()
  if (statusLower === 'rejected') return true
  if (complaint.slaPause?.isPaused === true) return true

  if (statusLower === 'resolved') {
    const createdMs = parseTimestamp(complaint.createdAt)
    const resolvedMs =
      parseTimestamp(complaint.resolvedAt) || parseTimestamp(complaint.updatedAt)

    if (!createdMs || !resolvedMs) return true

    const effectiveDeadlineMs = parseTimestamp(complaint.effectiveSlaDeadline)
    const durationHours = getSlaDurationHours(complaint.category, complaint.department)
    const targetMs = effectiveDeadlineMs || createdMs + durationHours * 3600000
    return resolvedMs <= targetMs
  }

  return !isSlaBreached(complaint, nowMs)
}

function createDepartmentBucket(department) {
  return {
    department,
    slaTargetHours: getSlaDurationHours(null, department),
    totalAssigned: 0,
    resolvedCount: 0,
    resolvedWithDurationCount: 0,
    totalResolutionHours: 0,
    slaCompliantCount: 0,
    overdueBacklog: 0,
  }
}

/**
 * Computes Municipal Department Performance & SLA Compliance Scorecards
 * across assigned complaints.
 *
 * @param {Array<Object>} [complaints=[]]
 * @param {number} [nowMs=Date.now()]
 * @returns {{
 *   departments: Array<{
 *     department: string,
 *     slaTargetHours: number,
 *     totalAssigned: number,
 *     resolvedCount: number,
 *     avgResolutionHours: number | null,
 *     slaComplianceRate: number | null,
 *     overdueBacklog: number,
 *     complianceTone: 'good' | 'warning' | 'critical' | 'neutral',
 *     backlogTone: 'good' | 'warning' | 'critical',
 *     turnaroundTone: 'good' | 'warning' | 'critical' | 'neutral',
 *   }>,
 *   summary: {
 *     totalAssigned: number,
 *     totalResolved: number,
 *     avgResolutionHours: number | null,
 *     slaComplianceRate: number | null,
 *     overdueBacklog: number,
 *   }
 * }}
 */
export function calculateDepartmentScorecards(complaints = [], nowMs = Date.now()) {
  const buckets = new Map(
    STANDARD_DEPARTMENTS.map((dept) => [dept, createDepartmentBucket(dept)])
  )

  let summaryAssigned = 0
  let summaryResolved = 0
  let summaryResolvedWithDuration = 0
  let summaryTotalResolutionHours = 0
  let summarySlaCompliant = 0
  let summaryOverdueBacklog = 0

  if (Array.isArray(complaints)) {
    for (const complaint of complaints) {
      if (!complaint || typeof complaint !== 'object') continue
      const department = normalizeAssignedDepartment(complaint.department)
      if (!department) continue

      if (!buckets.has(department)) {
        buckets.set(department, createDepartmentBucket(department))
      }

      const bucket = buckets.get(department)
      bucket.totalAssigned += 1
      summaryAssigned += 1

      const statusLower = (complaint.status || '').toLowerCase()
      const isResolved = statusLower === 'resolved'
      const isRejected = statusLower === 'rejected'

      if (isResolved) {
        bucket.resolvedCount += 1
        summaryResolved += 1

        const createdMs = parseTimestamp(complaint.createdAt)
        const resolvedMs =
          parseTimestamp(complaint.resolvedAt) || parseTimestamp(complaint.updatedAt)

        if (createdMs && resolvedMs) {
          const durationHours = Math.max(0, resolvedMs - createdMs) / 3600000
          bucket.resolvedWithDurationCount += 1
          bucket.totalResolutionHours += durationHours
          summaryResolvedWithDuration += 1
          summaryTotalResolutionHours += durationHours
        }
      }

      if (isComplaintSlaCompliant(complaint, nowMs)) {
        bucket.slaCompliantCount += 1
        summarySlaCompliant += 1
      }

      if (
        !isResolved &&
        !isRejected &&
        complaint.slaPause?.isPaused !== true &&
        isSlaBreached(complaint, nowMs)
      ) {
        bucket.overdueBacklog += 1
        summaryOverdueBacklog += 1
      }
    }
  }

  const departments = Array.from(buckets.values())
    .map((bucket) => {
      const avgRaw = safeDivide(
        bucket.totalResolutionHours,
        bucket.resolvedWithDurationCount
      )
      const complianceRaw = safeDivide(bucket.slaCompliantCount, bucket.totalAssigned)

      const avgResolutionHours =
        avgRaw !== null ? Math.round(avgRaw * 10) / 10 : null
      const slaComplianceRate =
        complianceRaw !== null ? Math.round(complianceRaw * 1000) / 10 : null

      return {
        department: bucket.department,
        slaTargetHours: bucket.slaTargetHours,
        totalAssigned: bucket.totalAssigned,
        resolvedCount: bucket.resolvedCount,
        avgResolutionHours,
        slaComplianceRate,
        overdueBacklog: bucket.overdueBacklog,
        complianceTone: getSlaComplianceTone(slaComplianceRate),
        backlogTone: getBacklogTone(bucket.overdueBacklog),
        turnaroundTone: getTurnaroundTone(avgResolutionHours, bucket.slaTargetHours),
      }
    })
    .sort((a, b) => b.totalAssigned - a.totalAssigned || a.department.localeCompare(b.department))

  const summaryAvgRaw = safeDivide(
    summaryTotalResolutionHours,
    summaryResolvedWithDuration
  )
  const summaryComplianceRaw = safeDivide(summarySlaCompliant, summaryAssigned)

  return {
    departments,
    summary: {
      totalAssigned: summaryAssigned,
      totalResolved: summaryResolved,
      avgResolutionHours:
        summaryAvgRaw !== null ? Math.round(summaryAvgRaw * 10) / 10 : null,
      slaComplianceRate:
        summaryComplianceRaw !== null
          ? Math.round(summaryComplianceRaw * 1000) / 10
          : null,
      overdueBacklog: summaryOverdueBacklog,
    },
  }
}
