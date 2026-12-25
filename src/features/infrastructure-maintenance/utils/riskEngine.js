import { parseCoordinates } from '@/utils/geo'
import { parseTimestamp } from '@/utils/sla'
import { haversineDistanceMeters } from '@/utils/utilityGeospatial'
import {
  ASSESSMENT_VERSION,
  DEFAULT_RISK_WEIGHTS,
  MAINTENANCE_ACTION_MAP,
  MAINTENANCE_DISCLAIMER,
  RISK_THRESHOLDS,
} from '../config'

function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, val))
}

export function classifyRiskLevel(score) {
  const s = clamp(Math.round(score ?? 0))
  for (const t of RISK_THRESHOLDS) {
    if (s >= t.min && s <= t.max) return t.id
  }
  return 'LOW'
}

/**
 * Groups complaints by category and geographical proximity (default 200m).
 * Excludes duplicate/merged records and invalid coordinates.
 */
export function groupRecurringComplaints(complaints = [], { proximityMeters = 200 } = {}) {
  const seenIds = new Set()
  const valid = []

  for (const c of complaints) {
    if (!c || !c.id || c.mergedInto) continue
    if (seenIds.has(c.id)) continue
    const coords = parseCoordinates(c)
    if (!coords) continue
    seenIds.add(c.id)
    valid.push({
      ...c,
      _coords: coords,
      _category: String(c.category || 'other').trim().toLowerCase(),
      _ts: parseTimestamp(c.createdAt) || 0,
    })
  }

  const visited = new Set()
  const groups = []

  for (let i = 0; i < valid.length; i++) {
    if (visited.has(valid[i].id)) continue
    const seed = valid[i]
    const cluster = [seed]
    visited.add(seed.id)

    for (let j = i + 1; j < valid.length; j++) {
      const candidate = valid[j]
      if (visited.has(candidate.id)) continue
      if (candidate._category !== seed._category) continue
      const dist = haversineDistanceMeters(
        [seed._coords.lng, seed._coords.lat],
        [candidate._coords.lng, candidate._coords.lat]
      )
      if (dist <= proximityMeters) {
        visited.add(candidate.id)
        cluster.push(candidate)
      }
    }

    const avgLat = cluster.reduce((s, x) => s + x._coords.lat, 0) / cluster.length
    const avgLng = cluster.reduce((s, x) => s + x._coords.lng, 0) / cluster.length
    const latKey = avgLat.toFixed(4).replace('.', '_')
    const lngKey = avgLng.toFixed(4).replace('.', '_')
    const groupId = `${seed._category.replace(/[^a-z0-9]+/g, '-')}_${latKey}_${lngKey}`

    groups.push({
      groupId,
      category: seed._category,
      categoryLabel: seed.category || 'Other',
      departmentId: seed.department || seed.assignedDepartment || 'Unassigned',
      location: { latitude: Number(avgLat.toFixed(5)), longitude: Number(avgLng.toFixed(5)) },
      complaints: cluster,
      relatedComplaintIds: cluster.map((x) => x.id),
    })
  }

  return groups
}

/**
 * Computes deterministic, explainable 0-100 risk score for a complaint group.
 * Missing factors are excluded and remaining weights renormalized.
 */
export function calculateRiskScore(
  group,
  { weights = DEFAULT_RISK_WEIGHTS, nowMs = Date.now() } = {}
) {
  const complaints = group?.complaints || []
  const count = complaints.length

  const factorScores = {}
  const missingFactors = []
  const contributingFactors = []

  // 1. Recurrence frequency (1 -> 15, 2 -> 40, 3 -> 65, 4 -> 85, 5+ -> 100)
  const recurrenceScore = count >= 5 ? 100 : count === 4 ? 85 : count === 3 ? 65 : count === 2 ? 40 : 15
  factorScores.recurrenceFrequency = recurrenceScore
  if (count >= 2) {
    contributingFactors.push(`${count} complaints reported in the same ${group.categoryLabel} area`)
  }

  // 2. Post-resolution recurrence / reopened
  const reopenedOrRepeat = complaints.filter((c) => {
    const st = String(c.status || '').toLowerCase()
    return st === 'reopened' || st === 'resolved' || st === 'closed'
  })
  const hasResolvedEarlier = complaints.some((c) =>
    ['resolved', 'closed'].includes(String(c.status || '').toLowerCase())
  )
  const hasOpenAfter = complaints.some((c) =>
    ['pending', 'in progress', 'in_progress', 'reopened', 'on hold', 'on_hold'].includes(
      String(c.status || '').toLowerCase()
    )
  )
  const postResScore =
    hasResolvedEarlier && hasOpenAfter
      ? 85
      : reopenedOrRepeat.some((c) => String(c.status || '').toLowerCase() === 'reopened')
        ? 75
        : count >= 2
          ? 30
          : 0
  factorScores.postResolutionRecurrence = postResScore
  if (postResScore >= 70) {
    contributingFactors.push('Previous resolution or reopening followed by new complaint activity')
  }

  // 3. Unresolved complaint duration
  const openComplaints = complaints.filter(
    (c) => !['resolved', 'closed', 'rejected', 'cancelled'].includes(String(c.status || '').toLowerCase())
  )
  if (openComplaints.length > 0) {
    const maxOpenDays = Math.max(
      ...openComplaints.map((c) => (c._ts > 0 ? Math.max(0, (nowMs - c._ts) / (1000 * 60 * 60 * 24)) : 0))
    )
    const durationScore = clamp((maxOpenDays / 30) * 100)
    factorScores.unresolvedDuration = Math.round(durationScore)
    if (maxOpenDays >= 7) {
      contributingFactors.push(`Unresolved complaint open for ~${Math.round(maxOpenDays)} day(s)`)
    }
  } else {
    factorScores.unresolvedDuration = 0
  }

  // 4. Historical complaint severity (if priority/severity field exists)
  const severityMap = { critical: 100, high: 80, medium: 50, low: 25 }
  const withSev = complaints
    .map((c) => severityMap[String(c.priority || c.severity || '').toLowerCase()])
    .filter((v) => typeof v === 'number')
  if (withSev.length > 0) {
    factorScores.historicalSeverity = Math.round(withSev.reduce((s, v) => s + v, 0) / withSev.length)
    if (factorScores.historicalSeverity >= 75) {
      contributingFactors.push('High historical complaint priority/severity')
    }
  } else {
    missingFactors.push('historicalSeverity')
  }

  // 5. Recent complaint frequency (last 30 days)
  const thirtyDaysAgo = nowMs - 30 * 24 * 60 * 60 * 1000
  const recentCount = complaints.filter((c) => c._ts >= thirtyDaysAgo).length
  const recentScore = recentCount >= 4 ? 100 : recentCount === 3 ? 75 : recentCount === 2 ? 50 : recentCount === 1 ? 25 : 0
  factorScores.recentFrequency = recentScore
  if (recentCount >= 2) {
    contributingFactors.push(`${recentCount} complaint(s) recorded within the last 30 days`)
  }

  // 6. Maintenance history (not fabricated if absent)
  missingFactors.push('maintenanceHistory')

  // Weighted average over available factors only
  let weightedSum = 0
  let totalWeight = 0
  for (const [key, score] of Object.entries(factorScores)) {
    const w = Number(weights[key] ?? 0)
    if (w > 0 && typeof score === 'number') {
      weightedSum += score * w
      totalWeight += w
    }
  }

  const riskScore = totalWeight > 0 ? Math.round(clamp(weightedSum / totalWeight)) : 0
  const riskLevel = classifyRiskLevel(riskScore)
  const dataCompleteness = Math.round((totalWeight / 1) * 100) / 100

  return {
    riskScore,
    riskLevel,
    factorScores,
    contributingFactors: contributingFactors.length
      ? contributingFactors
      : ['Single or low-activity complaint record in this location'],
    missingFactors,
    dataCompleteness,
    assessmentVersion: ASSESSMENT_VERSION,
  }
}

export function generateAssessmentsAndRecommendations(
  complaints = [],
  { proximityMeters = 200, minRecommendationRisk = 60, weights = DEFAULT_RISK_WEIGHTS, nowMs = Date.now() } = {}
) {
  const groups = groupRecurringComplaints(complaints, { proximityMeters })
  const assessments = []
  const recommendations = []

  for (const group of groups) {
    const scored = calculateRiskScore(group, { weights, nowMs })
    const assessment = {
      id: group.groupId,
      location: group.location,
      category: group.categoryLabel,
      categoryKey: group.category,
      departmentId: group.departmentId,
      relatedComplaintIds: group.relatedComplaintIds,
      complaintCount: group.relatedComplaintIds.length,
      ...scored,
      disclaimer: MAINTENANCE_DISCLAIMER,
    }
    assessments.push(assessment)

    if (scored.riskScore >= minRecommendationRisk && group.relatedComplaintIds.length >= 2) {
      const actionKey =
        Object.keys(MAINTENANCE_ACTION_MAP).find((k) => group.category.includes(k)) || 'default'
      recommendations.push({
        id: `rec_${group.groupId}`,
        assessmentId: group.groupId,
        location: group.location,
        category: group.categoryLabel,
        relatedComplaintIds: group.relatedComplaintIds,
        riskScore: scored.riskScore,
        riskLevel: scored.riskLevel,
        explanation: scored.contributingFactors.join('; '),
        suggestedAction: MAINTENANCE_ACTION_MAP[actionKey],
        priority: scored.riskLevel === 'CRITICAL' ? 'critical' : 'high',
        departmentId: group.departmentId,
        status: 'generated',
      })
    }
  }

  return {
    assessments: assessments.sort((a, b) => b.riskScore - a.riskScore),
    recommendations: recommendations.sort((a, b) => b.riskScore - a.riskScore),
  }
}
