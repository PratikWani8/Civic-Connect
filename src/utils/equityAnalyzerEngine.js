import { parseCoordinates, findWardForCoordinates } from './geo'
import { getNormalizedWards } from './wardBoundaries'
import { parseTimestamp, isSlaBreached } from './sla'
import {
  DEFAULT_EQUITY_WEIGHTS,
  DEFAULT_UNDERSERVED_THRESHOLDS,
  EQUITY_DISCLAIMER,
} from '@/config/equityAnalyzer'

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function round1(value) {
  return value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Math.round(value * 10) / 10
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value))
}

export function resolveComplaintWardId(complaint, wards) {
  if (!complaint) return null
  if (complaint.wardId && wards.some((w) => w.wardId === complaint.wardId)) {
    return complaint.wardId
  }
  const coords = parseCoordinates(complaint)
  if (coords) {
    const matched = findWardForCoordinates(coords, wards)
    if (matched?.wardId) return matched.wardId
  }
  return null
}

/**
 * Aggregates complaint records into ward-level service indicators.
 * Deduplicates by complaint.id to prevent double counting.
 */
export function aggregateWardMetrics(
  complaints = [],
  { wards = getNormalizedWards(), timeWindowDays = null, department = 'all', nowMs = Date.now() } = {}
) {
  const cutoffMs = timeWindowDays ? nowMs - timeWindowDays * 24 * 60 * 60 * 1000 : 0
  const seenIds = new Set()

  const buckets = new Map()
  for (const ward of wards) {
    buckets.set(ward.wardId, {
      wardId: ward.wardId,
      wardName: ward.wardName,
      zoneName: ward.zoneName || '',
      total: 0,
      resolved: 0,
      pending: 0,
      overdue: 0,
      slaCompliant: 0,
      resolutionHours: [],
      categoryCounts: {},
      departments: new Set(),
      missingTimestamps: 0,
    })
  }

  let unassignedCount = 0

  for (const c of complaints) {
    if (!c) continue
    if (c.id) {
      if (seenIds.has(c.id)) continue
      seenIds.add(c.id)
    }

    if (department && department !== 'all') {
      const cDept = (c.department || c.assignedDepartment || '').toLowerCase()
      if (cDept !== department.toLowerCase()) continue
    }

    const createdMs = parseTimestamp(c.createdAt)
    if (cutoffMs > 0 && createdMs && createdMs < cutoffMs) continue

    const wardId = resolveComplaintWardId(c, wards)
    if (!wardId || !buckets.has(wardId)) {
      unassignedCount += 1
      continue
    }

    const b = buckets.get(wardId)
    b.total += 1

    const dept = c.department || c.assignedDepartment
    if (dept) b.departments.add(dept)

    const cat = c.category || 'Uncategorized'
    b.categoryCounts[cat] = (b.categoryCounts[cat] || 0) + 1

    const status = (c.status || '').toLowerCase()
    const isResolved = status === 'resolved' || status === 'closed'
    const breached = isSlaBreached(c, nowMs)

    if (breached) b.overdue += 1
    else b.slaCompliant += 1

    if (isResolved) {
      b.resolved += 1
      const resolvedMs = parseTimestamp(c.resolvedAt || c.updatedAt)
      if (createdMs && resolvedMs && resolvedMs >= createdMs) {
        b.resolutionHours.push((resolvedMs - createdMs) / (1000 * 60 * 60))
      } else {
        b.missingTimestamps += 1
      }
    } else {
      b.pending += 1
    }
  }

  const wardMetrics = [...buckets.values()].map((b) => {
    const hasData = b.total > 0
    const resolutionRate = hasData ? (b.resolved / b.total) * 100 : null
    const backlogRate = hasData ? (b.pending / b.total) * 100 : null
    const overdueRate = hasData ? (b.overdue / b.total) * 100 : null
    const slaCompliance = hasData ? (b.slaCompliant / b.total) * 100 : null
    const avgResolutionHours = b.resolutionHours.length
      ? b.resolutionHours.reduce((sum, h) => sum + h, 0) / b.resolutionHours.length
      : null
    const medianResolutionHours = median(b.resolutionHours)

    // Repeat issue rate: complaints in categories appearing >= 2 times in this ward
    const repeatCount = Object.values(b.categoryCounts)
      .filter((cnt) => cnt >= 2)
      .reduce((sum, cnt) => sum + cnt, 0)
    const repeatIssueRate = hasData ? (repeatCount / b.total) * 100 : null

    return {
      wardId: b.wardId,
      wardName: b.wardName,
      zoneName: b.zoneName,
      totalComplaints: b.total,
      resolvedComplaints: b.resolved,
      pendingComplaints: b.pending,
      overdueComplaints: b.overdue,
      resolutionRate: round1(resolutionRate),
      backlogRate: round1(backlogRate),
      overdueRate: round1(overdueRate),
      slaCompliance: round1(slaCompliance),
      avgResolutionHours: round1(avgResolutionHours),
      medianResolutionHours: round1(medianResolutionHours),
      repeatIssueRate: round1(repeatIssueRate),
      resolutionSampleSize: b.resolutionHours.length,
      missingTimestampCount: b.missingTimestamps,
      categoryCounts: b.categoryCounts,
      departments: [...b.departments],
      dataSufficient: b.total > 0,
    }
  })

  return { wardMetrics, unassignedCount }
}

/**
 * Calculates a transparent 0-100 Municipal Service Equity Score for each ward.
 * Returns null score when source data is insufficient rather than fabricating one.
 */
export function calculateWardEquityScore(metric, weights = DEFAULT_EQUITY_WEIGHTS) {
  if (!metric || !metric.dataSufficient || metric.totalComplaints === 0) {
    return {
      score: null,
      dimensionScores: {},
      missingIndicators: ['All complaint indicators (no records in selected period)'],
      disclaimer: EQUITY_DISCLAIMER,
    }
  }

  const normalized = {}
  const missingIndicators = []

  if (metric.resolutionRate !== null) {
    normalized.resolutionRate = clamp(metric.resolutionRate)
  } else missingIndicators.push('resolutionRate')

  if (metric.slaCompliance !== null) {
    normalized.slaCompliance = clamp(metric.slaCompliance)
  } else missingIndicators.push('slaCompliance')

  if (metric.backlogRate !== null) {
    normalized.backlogRate = clamp(100 - metric.backlogRate)
  } else missingIndicators.push('backlogRate')

  if (metric.avgResolutionHours !== null) {
    // 0h -> 100, 168h (7 days) -> 0
    normalized.avgResolutionSpeed = clamp(100 - (metric.avgResolutionHours / 168) * 100)
  } else missingIndicators.push('avgResolutionSpeed')

  if (metric.repeatIssueRate !== null) {
    normalized.repeatIssueRate = clamp(100 - metric.repeatIssueRate)
  } else missingIndicators.push('repeatIssueRate')

  let weightedSum = 0
  let activeWeight = 0
  for (const [key, value] of Object.entries(normalized)) {
    const w = Number(weights[key] ?? 0)
    if (w > 0) {
      weightedSum += value * w
      activeWeight += w
    }
  }

  const score = activeWeight > 0 ? Math.round(weightedSum / activeWeight) : null

  return {
    score,
    dimensionScores: Object.fromEntries(
      Object.entries(normalized).map(([k, v]) => [k, Math.round(v)])
    ),
    missingIndicators,
    disclaimer: EQUITY_DISCLAIMER,
  }
}

/**
 * Multi-indicator underserved-area detection.
 * Never flags a ward solely because of low complaint volume.
 */
export function detectUnderservedWard(
  metric,
  thresholds = DEFAULT_UNDERSERVED_THRESHOLDS
) {
  if (!metric || metric.totalComplaints < thresholds.minComplaintsForFlag) {
    return {
      isFlagged: false,
      status: 'insufficient_data',
      triggeredIndicators: [],
      explanation: `Insufficient complaint records (${metric?.totalComplaints ?? 0} < ${thresholds.minComplaintsForFlag}) to evaluate service gaps reliably.`,
    }
  }

  const triggered = []

  if (metric.resolutionRate !== null && metric.resolutionRate < thresholds.lowResolutionRatePct) {
    triggered.push(
      `Low resolution rate (${metric.resolutionRate}% < ${thresholds.lowResolutionRatePct}%)`
    )
  }
  if (metric.slaCompliance !== null && metric.slaCompliance < thresholds.lowSlaCompliancePct) {
    triggered.push(
      `Low SLA compliance (${metric.slaCompliance}% < ${thresholds.lowSlaCompliancePct}%)`
    )
  }
  if (metric.backlogRate !== null && metric.backlogRate > thresholds.highBacklogRatePct) {
    triggered.push(
      `High unresolved backlog (${metric.backlogRate}% > ${thresholds.highBacklogRatePct}%)`
    )
  }
  if (
    metric.avgResolutionHours !== null &&
    metric.avgResolutionHours > thresholds.highAvgResolutionHours
  ) {
    triggered.push(
      `Slow average resolution (${metric.avgResolutionHours}h > ${thresholds.highAvgResolutionHours}h)`
    )
  }

  const isFlagged = triggered.length >= thresholds.minIndicatorsTriggered

  return {
    isFlagged,
    status: isFlagged ? 'underserved_attention' : 'performing_adequately',
    triggeredIndicators: triggered,
    explanation: isFlagged
      ? `Flagged due to ${triggered.length} service gaps: ${triggered.join('; ')}.`
      : triggered.length === 1
        ? `Only one indicator triggered (${triggered[0]}); monitoring without flagging as underserved.`
        : 'All evaluated indicators are within configured thresholds for the selected period.',
  }
}

/**
 * Generates evidence-backed resource allocation recommendations for flagged wards.
 */
export function generateRecommendations(analyzedWards = []) {
  const recommendations = []

  for (const w of analyzedWards) {
    if (!w.underserved?.isFlagged) continue

    const topCategoryEntry = Object.entries(w.categoryCounts || {}).sort((a, b) => b[1] - a[1])[0]
    const topCategory = topCategoryEntry ? topCategoryEntry[0] : 'General Civic Services'
    const priority = w.underserved.triggeredIndicators.length >= 3 ? 'high' : 'medium'

    recommendations.push({
      id: `rec-${w.wardId}`,
      wardId: w.wardId,
      wardName: w.wardName,
      department: w.departments?.[0] || 'Municipal Operations',
      issue: `${topCategory} backlog and service gap`,
      supportingIndicators: w.underserved.triggeredIndicators,
      reason: w.underserved.explanation,
      priority,
      recommendedAction: `Review ${topCategory.toLowerCase()} maintenance capacity and SLA dispatch workflow in ${w.wardName}.`,
    })
  }

  return recommendations.sort((a, b) => (a.priority === 'high' ? -1 : b.priority === 'high' ? 1 : 0))
}

/**
 * Full pipeline: aggregates, scores, detects underserved wards, and generates recommendations.
 */
export function runEquityAnalysis(
  complaints,
  {
    wards = getNormalizedWards(),
    timeWindowDays = 90,
    department = 'all',
    weights = DEFAULT_EQUITY_WEIGHTS,
    thresholds = DEFAULT_UNDERSERVED_THRESHOLDS,
    nowMs = Date.now(),
  } = {}
) {
  const { wardMetrics, unassignedCount } = aggregateWardMetrics(complaints, {
    wards,
    timeWindowDays,
    department,
    nowMs,
  })

  const analyzedWards = wardMetrics.map((metric) => ({
    ...metric,
    scorecard: calculateWardEquityScore(metric, weights),
    underserved: detectUnderservedWard(metric, thresholds),
  }))

  const recommendations = generateRecommendations(analyzedWards)

  const totalComplaints = analyzedWards.reduce((s, w) => s + w.totalComplaints, 0)
  const totalResolved = analyzedWards.reduce((s, w) => s + w.resolvedComplaints, 0)
  const totalPending = analyzedWards.reduce((s, w) => s + w.pendingComplaints, 0)
  const totalOverdue = analyzedWards.reduce((s, w) => s + w.overdueComplaints, 0)
  const wardsWithData = analyzedWards.filter((w) => w.dataSufficient).length
  const flaggedWards = analyzedWards.filter((w) => w.underserved.isFlagged).length

  const validAvgHours = analyzedWards
    .map((w) => w.avgResolutionHours)
    .filter((h) => h !== null)
  const overallAvgResolutionHours = validAvgHours.length
    ? round1(validAvgHours.reduce((s, h) => s + h, 0) / validAvgHours.length)
    : null

  return {
    summary: {
      totalWards: analyzedWards.length,
      wardsWithData,
      totalComplaints,
      overallResolutionRate: totalComplaints > 0 ? round1((totalResolved / totalComplaints) * 100) : null,
      overallAvgResolutionHours,
      totalUnresolved: totalPending,
      totalOverdue,
      flaggedWards,
      unassignedCount,
    },
    wards: analyzedWards,
    recommendations,
    disclaimer: EQUITY_DISCLAIMER,
  }
}
