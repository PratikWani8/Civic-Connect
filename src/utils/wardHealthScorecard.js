import { parseCoordinates, findWardForCoordinates } from './geo'
import { getNormalizedWards } from './wardBoundaries'
import { parseTimestamp, isSlaBreached } from './sla'
import { WARD_POLICY, validateWardPolicy } from '../config/wardScoring'
import { summarizeComplaints, resolutionHours, isResolved, roundOne, coverageText } from './municipalAnalytics'
import { toCsv, downloadCsv, formatDateStamp } from './csv'

/**
 * Filter complaints by time window, category, and resolution speed.
 *
 * @param {Array<Object>} complaints
 * @param {Object} [filters]
 * @param {number} [nowMs=Date.now()]
 * @returns {Array<Object>}
 */
export function filterComplaintsForAnalytics(
  complaints,
  { timeWindow = 'all', category = 'all', resolutionSpeed = 'all' } = {},
  nowMs = Date.now()
) {
  if (!Array.isArray(complaints)) return []

  const timeWindowDays =
    timeWindow === '30'
      ? 30
      : timeWindow === '90'
        ? 90
        : timeWindow === '365'
          ? 365
          : null

  const cutoffMs = timeWindowDays ? nowMs - timeWindowDays * 24 * 60 * 60 * 1000 : 0

  return complaints.filter((c) => {
    if (!c) return false

    // 1. Time window filter
    if (timeWindowDays) {
      const createdMs = parseTimestamp(c.createdAt) || 0
      if (!createdMs || createdMs < cutoffMs || createdMs > nowMs) {
        return false
      }
    }

    // 2. Category filter
    if (category && category !== 'all' && category !== 'All') {
      if ((c.category || '').toLowerCase() !== category.toLowerCase()) {
        return false
      }
    }

    // 3. Resolution speed filter
    if (resolutionSpeed && resolutionSpeed !== 'all') {
      const resolved = isResolved(c)
      const durationHours = resolutionHours(c)
      if (resolved && durationHours == null) return false

      if (resolutionSpeed === 'fast') {
        // Fast: resolved within <= 24 hours
        if (!resolved || durationHours > 24) return false
      } else if (resolutionSpeed === 'standard') {
        // Standard: resolved within 24 to 72 hours
        if (!resolved || durationHours <= 24 || durationHours > 72) return false
      } else if (resolutionSpeed === 'slow') {
        // Slow: resolved in > 72 hours OR currently open and breached SLA
        const breached = isSlaBreached(c, nowMs)
        if (resolved) {
          if (durationHours <= 72) return false
        } else {
          if (!breached) return false
        }
      }
    }

    return true
  })
}

/**
 * Resolves a complaint to a specific ward ID.
 */
export function resolveComplaintWard(complaint, wards = getNormalizedWards()) {
  if (!complaint) return null

  // Direct wardId property
  if (complaint.wardId || complaint.ward) {
    const direct = wards.find(
      (w) => w.wardId.toUpperCase() === String(complaint.wardId || complaint.ward).toUpperCase()
    )
    if (direct) return direct
  }

  // Coordinate check via pointInPolygon
  const coords = parseCoordinates(complaint)
  if (coords) {
    const matched = findWardForCoordinates(coords)
    if (matched) {
      const found = wards.find((w) => w.wardId.toUpperCase() === matched.wardId.toUpperCase())
      if (found) return found
    }
  }

  // Fallback: search ward name in address or wardId
  const addr = (complaint.address || '').toLowerCase()
  for (const ward of wards) {
    if (
      addr.includes(ward.wardId.toLowerCase()) ||
      addr.includes(ward.wardName.toLowerCase())
    ) {
      return ward
    }
  }

  return null
}

/**
 * Computes Ward Infrastructure Health Scorecard metrics across municipal wards.
 *
 * @param {Array<Object>} complaints
 * @param {Array<Object>} [wards]
 * @param {Object} [filters]
 * @param {number} [nowMs=Date.now()]
 * @param {Object} [policy] Validated scoring parameters
 * @returns {Object} { wardScorecards, citywideSummary, filteredComplaints }
 */
export function calculateWardHealthScorecards(
  complaints = [],
  wards = getNormalizedWards(),
  filters = {},
  nowMs = Date.now(),
  policy = WARD_POLICY
) {
  validateWardPolicy(policy)
  const filtered = filterComplaintsForAnalytics(complaints, filters, nowMs)

  // Group complaints by ward
  const wardMap = new Map()
  for (const ward of wards) {
    wardMap.set(ward.wardId, {
      ward,
      complaints: [],
    })
  }

  const unassignedComplaints = []

  for (const complaint of filtered) {
    const resolvedWard = resolveComplaintWard(complaint, wards)
    const wardId = resolvedWard?.wardId

    if (wardId && wardMap.has(wardId)) {
      wardMap.get(wardId).complaints.push(complaint)
    } else {
      unassignedComplaints.push(complaint)
    }
  }

  const wardScorecards = []
  const gradeFor = score => policy.grades.find(g => score >= g.min)
  for (const { ward, complaints: items } of wardMap.values()) {
    const metrics = summarizeComplaints(items, nowMs)
    const { total, resolved, avgRating, averageResolutionTimeHours, resolutionRate, slaComplianceRate } = metrics
    const openIssues = total - resolved
    const satisfaction = (avgRating ?? policy.fallbackStars) * 20
    const { weights } = policy
    let score = weights.sla * slaComplianceRate + weights.satisfaction * satisfaction +
      weights.resolution * resolutionRate
    if (averageResolutionTimeHours > policy.resolutionHours) score -= policy.resolutionPenalty
    if (openIssues > policy.backlogLimit) score -= policy.backlogPenalty

    const healthScore = slaComplianceRate == null ? null :
      Math.max(policy.minimumScore, Math.min(100, Math.round(score)))
    const grade = healthScore == null ? {
      healthGrade: 'N/A', healthColor: '#64748b', budgetPriority: 'Insufficient data',
      budgetRecommendation: 'No allocation recommendation available.',
    } : gradeFor(healthScore)
    const counts = new Map()
    for (const item of items) {
      const category = item.category || 'Other'
      counts.set(category, (counts.get(category) || 0) + 1)
    }
    wardScorecards.push({
      ...ward, ...grade, healthScore, policyVersion: policy.version,
      totalIssues: total, resolvedIssues: resolved, openIssues,
      averageResolutionTimeHours, slaComplianceRate,
      citizenSatisfactionStars: avgRating,
      citizenSatisfactionIndex: avgRating == null ? null : roundOne(avgRating * 20),
      fallbackStars: avgRating == null && healthScore != null ? policy.fallbackStars : null,
      ratedCount: metrics.ratedCount, durationCount: metrics.durationCount, slaCount: metrics.slaCount,
      resolutionRate: resolutionRate == null ? null : roundOne(resolutionRate),
      topCategory: [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'N/A',
    })
  }

  wardScorecards.sort((a, b) => (a.healthScore ?? Infinity) - (b.healthScore ?? Infinity))
  const scored = wardScorecards.filter(w => w.healthScore != null)
  const city = summarizeComplaints(filtered, nowMs)
  const citywideHealthScore = scored.length
    ? Math.round(scored.reduce((sum, w) => sum + w.healthScore, 0) / scored.length) : null
  const citywideSummary = {
    policyVersion: policy.version,
    totalComplaints: city.total,
    durationCount: city.durationCount,
    ratedCount: city.ratedCount,
    slaCount: city.slaCount,
    resolvedComplaints: city.resolved,
    openComplaints: city.total - city.resolved,
    unassignedCount: unassignedComplaints.length,
    scoredWardCount: scored.length,
    averageResolutionTimeHours: city.averageResolutionTimeHours,
    slaComplianceRate: city.slaComplianceRate,
    citizenSatisfactionStars: city.avgRating,
    citywideHealthScore,
    healthGrade: citywideHealthScore == null ? 'N/A' : gradeFor(citywideHealthScore).healthGrade,
    topPerformingWard: scored.at(-1),
    mostDistressedWard: scored[0],
  }

  return { wardScorecards, citywideSummary, filteredComplaints: filtered, unassignedComplaints, policyVersion: policy.version }
}

/**
 * Exports Ward Health Scorecards to a formatted CSV spreadsheet.
 *
 * @param {Array<Object>} wardScorecards
 * @param {Object} [filters]
 * @param {Date} [now=new Date()]
 * @param {Object} [coverage] Source snapshot and active filters
 */
export function exportWardScorecardsCsv(wardScorecards, filters = {}, now = new Date(), coverage) {
  const headers = [
    'Ward ID',
    'Ward Name',
    'Municipal Zone',
    'Total Issues',
    'Resolved Issues',
    'Open Issues',
    'Average Resolution Time (Hours)',
    'SLA Compliance Rate (%)',
    'Citizen Satisfaction (1-5 Stars)',
    'Infrastructure Health Score (0-100)',
    'Health Grade',
    'Budget Allocation Priority',
    'Primary Infrastructure Backlog',
    'Councilor Office',
    'Helpline', 'Policy Version', 'Fallback Stars Used', 'Rated', 'Timed Resolutions', 'SLA Sample', 'Coverage',
  ]

  const scope = coverage ? coverageText(coverage) : JSON.stringify(filters)
  const rows = wardScorecards.map((w) => [
    w.wardId,
    w.wardName,
    w.zoneName,
    w.totalIssues,
    w.resolvedIssues,
    w.openIssues,
    w.averageResolutionTimeHours,
    w.slaComplianceRate == null ? 'N/A' : `${w.slaComplianceRate}%`,
    w.citizenSatisfactionStars,
    w.healthScore,
    w.healthGrade,
    w.budgetPriority,
    w.topCategory,
    w.councilorOffice,
    w.helpline, w.policyVersion, w.fallbackStars, w.ratedCount, w.durationCount, w.slaCount,
    scope,
  ])

  const csvContent = toCsv(headers, rows)
  const filename = `ward-infrastructure-health-scorecard-${formatDateStamp(now)}.csv`
  downloadCsv(filename, csvContent)
}
