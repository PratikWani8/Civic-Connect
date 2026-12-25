import { parseCoordinates, findWardForCoordinates } from './geo'
import { getNormalizedWards } from './wardBoundaries'
import { parseTimestamp } from './sla'
import { haversineDistanceMeters } from './utilityGeospatial'
import {
  CATEGORY_COMPATIBILITY_PAIRS,
  DEFAULT_INTELLIGENCE_CONFIG,
  INTELLIGENCE_DISCLAIMER,
  INTERVENTION_TEMPLATES,
} from '@/config/rootCauseIntelligence'

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'near', 'with', 'from', 'that', 'this', 'have', 'has', 'are', 'was',
  'were', 'been', 'being', 'not', 'but', 'our', 'your', 'into', 'over', 'after', 'before',
])

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
}

export function normalizeComplaint(raw, wards = getNormalizedWards()) {
  if (!raw || !raw.id) return null
  const coords = parseCoordinates(raw)
  const ward = raw.wardId
    ? { wardId: raw.wardId, wardName: raw.wardName || raw.wardId }
    : coords
      ? findWardForCoordinates(coords, wards)
      : null
  const timestampMs = parseTimestamp(raw.createdAt)
  const text = `${raw.title || ''} ${raw.description || ''}`.trim()
  const tokens = tokenize(text)
  const category = String(raw.category || 'other').trim().toLowerCase()
  const department = String(raw.department || raw.assignedDepartment || 'Unassigned').trim()

  return {
    id: raw.id,
    ticketId: raw.ticketId || raw.id,
    title: raw.title || raw.category || 'Untitled Complaint',
    description: raw.description || '',
    category,
    department,
    wardId: ward?.wardId || null,
    wardName: ward?.wardName || null,
    coordinates: coords ? { lat: coords.lat, lng: coords.lng } : null,
    timestampMs: timestampMs || null,
    status: raw.status || 'pending',
    tokens,
    tokenSet: new Set(tokens),
  }
}

export function computeSemanticSimilarity(a, b) {
  if (!a.tokenSet.size || !b.tokenSet.size) return null
  let intersection = 0
  for (const t of a.tokenSet) {
    if (b.tokenSet.has(t)) intersection += 1
  }
  const union = a.tokenSet.size + b.tokenSet.size - intersection
  return union > 0 ? Math.round((intersection / union) * 100) / 100 : 0
}

export function computeGeographicSimilarity(a, b, maxDistanceMeters) {
  if (!a.coordinates || !b.coordinates) return { score: null, distanceMeters: null }
  const dist = haversineDistanceMeters(
    [a.coordinates.lng, a.coordinates.lat],
    [b.coordinates.lng, b.coordinates.lat]
  )
  if (dist > maxDistanceMeters) return { score: 0, distanceMeters: Math.round(dist) }
  return {
    score: Math.round((1 - dist / maxDistanceMeters) * 100) / 100,
    distanceMeters: Math.round(dist),
  }
}

export function computeTemporalSimilarity(a, b, maxTemporalDays) {
  if (!a.timestampMs || !b.timestampMs) return { score: null, diffDays: null }
  const diffDays = Math.abs(a.timestampMs - b.timestampMs) / (1000 * 60 * 60 * 24)
  if (diffDays > maxTemporalDays) return { score: 0, diffDays: Math.round(diffDays * 10) / 10 }
  return {
    score: Math.round((1 - diffDays / maxTemporalDays) * 100) / 100,
    diffDays: Math.round(diffDays * 10) / 10,
  }
}

export function computeCategoryCompatibility(catA, catB) {
  if (!catA || !catB) return null
  if (catA === catB) return 1
  const matchesPair = CATEGORY_COMPATIBILITY_PAIRS.some(
    ([x, y]) => (catA.includes(x) && catB.includes(y)) || (catA.includes(y) && catB.includes(x))
  )
  return matchesPair ? 0.8 : 0.1
}

export function buildRelationshipKey(idA, idB) {
  return [String(idA), String(idB)].sort().join('__')
}

export function detectComplaintRelationships(
  rawComplaints = [],
  config = DEFAULT_INTELLIGENCE_CONFIG
) {
  const wards = getNormalizedWards()
  const normalized = rawComplaints.map((c) => normalizeComplaint(c, wards)).filter(Boolean)
  const relationships = []
  const seenPairs = new Set()

  const weights = config.weights || DEFAULT_INTELLIGENCE_CONFIG.weights
  const maxDist = config.maxDistanceMeters ?? DEFAULT_INTELLIGENCE_CONFIG.maxDistanceMeters
  const maxDays = config.maxTemporalDays ?? DEFAULT_INTELLIGENCE_CONFIG.maxTemporalDays
  const minScore = config.minRelationshipScore ?? DEFAULT_INTELLIGENCE_CONFIG.minRelationshipScore

  for (let i = 0; i < normalized.length; i++) {
    for (let j = i + 1; j < normalized.length; j++) {
      const a = normalized[i]
      const b = normalized[j]
      const key = buildRelationshipKey(a.id, b.id)
      if (seenPairs.has(key)) continue

      const semantic = computeSemanticSimilarity(a, b)
      const geo = computeGeographicSimilarity(a, b, maxDist)
      const temp = computeTemporalSimilarity(a, b, maxDays)
      const catCompat = computeCategoryCompatibility(a.category, b.category)

      // Missing signals must NOT count as positive evidence.
      const signals = {
        semanticSimilarity: semantic,
        geographicSimilarity: geo.score,
        temporalSimilarity: temp.score,
        categoryCompatibility: catCompat,
      }

      let weightedSum = 0
      let activeWeight = 0
      let positiveSignals = 0

      for (const [signalKey, val] of Object.entries(signals)) {
        if (val !== null && val !== undefined) {
          const w = Number(weights[signalKey] ?? 0)
          weightedSum += val * w
          activeWeight += w
          if (val >= 0.4) positiveSignals += 1
        }
      }

      if (activeWeight === 0 || positiveSignals < 2) continue

      const confidenceScore = Math.round((weightedSum / activeWeight) * 100) / 100
      if (confidenceScore < minScore) continue

      const supportingEvidence = []
      if (semantic !== null && semantic >= 0.25) {
        supportingEvidence.push(`Similar complaint descriptions (${Math.round(semantic * 100)}% token overlap)`)
      }
      if (geo.distanceMeters !== null && geo.distanceMeters <= maxDist) {
        supportingEvidence.push(`Geographically close (${geo.distanceMeters} m apart)`)
      }
      if (temp.diffDays !== null && temp.diffDays <= maxDays) {
        supportingEvidence.push(`Reported within ${temp.diffDays} day(s) of each other`)
      }
      if (catCompat !== null && catCompat >= 0.8) {
        supportingEvidence.push(`Compatible categories (${a.category} & ${b.category})`)
      }

      seenPairs.add(key)
      relationships.push({
        id: key,
        sourceComplaintId: a.id,
        targetComplaintId: b.id,
        relationshipType:
          geo.distanceMeters !== null && geo.distanceMeters <= 100 ? 'LOCATED_NEAR' : 'RELATED_TO',
        confidenceScore,
        signals,
        supportingEvidence,
        reviewStatus: 'pending',
        analysisVersion: config.analysisVersion || '1.0',
      })
    }
  }

  return { normalizedComplaints: normalized, relationships }
}

/**
 * Groups related complaints into connected-component clusters and builds
 * tentative root-cause hypotheses with preventive intervention suggestions.
 */
export function generateRootCauseHypotheses(
  normalizedComplaints = [],
  relationships = [],
  config = DEFAULT_INTELLIGENCE_CONFIG
) {
  const byId = new Map(normalizedComplaints.map((c) => [c.id, c]))
  const adj = new Map()

  for (const rel of relationships) {
    if (!adj.has(rel.sourceComplaintId)) adj.set(rel.sourceComplaintId, [])
    if (!adj.has(rel.targetComplaintId)) adj.set(rel.targetComplaintId, [])
    adj.get(rel.sourceComplaintId).push(rel)
    adj.get(rel.targetComplaintId).push(rel)
  }

  const visited = new Set()
  const rootCauses = []
  const recommendations = []
  const minSize = config.minClusterSize ?? DEFAULT_INTELLIGENCE_CONFIG.minClusterSize

  for (const nodeId of adj.keys()) {
    if (visited.has(nodeId)) continue

    const queue = [nodeId]
    const clusterIds = []
    const clusterRels = new Set()
    visited.add(nodeId)

    while (queue.length > 0) {
      const curr = queue.shift()
      clusterIds.push(curr)
      for (const rel of adj.get(curr) || []) {
        clusterRels.add(rel)
        const next = rel.sourceComplaintId === curr ? rel.targetComplaintId : rel.sourceComplaintId
        if (!visited.has(next)) {
          visited.add(next)
          queue.push(next)
        }
      }
    }

    if (clusterIds.length < minSize) continue

    const clusterComplaints = clusterIds.map((id) => byId.get(id)).filter(Boolean)
    const relList = [...clusterRels]
    const avgConfidence = relList.length
      ? Math.round((relList.reduce((s, r) => s + r.confidenceScore, 0) / relList.length) * 100) / 100
      : 0

    const catCounts = {}
    const deptCounts = {}
    let affectedWardId = null
    for (const c of clusterComplaints) {
      catCounts[c.category] = (catCounts[c.category] || 0) + 1
      deptCounts[c.department] = (deptCounts[c.department] || 0) + 1
      if (!affectedWardId && c.wardId) affectedWardId = c.wardId
    }

    const dominantCategory = Object.entries(catCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'other'
    const dominantDept = Object.entries(deptCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unassigned'
    const templateKey = Object.keys(INTERVENTION_TEMPLATES).find((k) => dominantCategory.includes(k)) || 'default'
    const template = INTERVENTION_TEMPLATES[templateKey]

    const rcId = `rc-${clusterIds.slice().sort().slice(0, 2).join('-')}-${clusterIds.length}`
    const supportingEvidence = [...new Set(relList.flatMap((r) => r.supportingEvidence))].slice(0, 5)
    const missingEvidence = []
    if (clusterComplaints.some((c) => !c.coordinates)) {
      missingEvidence.push('One or more complaints are missing GPS coordinates.')
    }
    if (clusterComplaints.some((c) => !c.timestampMs)) {
      missingEvidence.push('One or more complaints are missing valid timestamps.')
    }

    rootCauses.push({
      id: rcId,
      title: `Suspected Recurring ${dominantCategory.toUpperCase()} Issue (${clusterIds.length} complaints)`,
      description: `Possible underlying ${dominantCategory} issue connecting ${clusterIds.length} related grievance(s). Requires field investigation to confirm.`,
      relatedComplaintIds: clusterIds,
      dominantCategory,
      department: dominantDept,
      affectedWardId: affectedWardId || 'Unknown',
      confidenceScore: avgConfidence,
      supportingEvidence,
      missingEvidence,
      status: 'suggested',
      disclaimer: INTELLIGENCE_DISCLAIMER,
    })

    recommendations.push({
      id: `int-${rcId}`,
      rootCauseId: rcId,
      title: template.title,
      objective: template.objective,
      department: dominantDept,
      relatedComplaintIds: clusterIds,
      supportingEvidence,
    })
  }

  return {
    rootCauses: rootCauses.sort((a, b) => b.confidenceScore - a.confidenceScore),
    recommendations,
  }
}

export function buildIntelligenceGraph(normalizedComplaints = [], relationships = [], rootCauses = []) {
  const nodes = []
  const edges = []
  const includedComplaints = new Set()

  for (const rc of rootCauses) {
    nodes.push({
      id: rc.id,
      type: 'root_cause',
      label: rc.title,
      status: rc.status,
      confidenceScore: rc.confidenceScore,
      meta: `${rc.relatedComplaintIds.length} complaints • ${rc.department}`,
    })
    for (const cid of rc.relatedComplaintIds) {
      includedComplaints.add(cid)
      edges.push({
        id: `${cid}__${rc.id}`,
        source: cid,
        target: rc.id,
        type: 'POSSIBLY_CAUSED_BY',
        confirmed: rc.status === 'verified',
      })
    }
  }

  for (const c of normalizedComplaints) {
    if (!includedComplaints.has(c.id)) continue
    nodes.push({
      id: c.id,
      type: 'complaint',
      label: c.ticketId,
      subtitle: c.title,
      category: c.category,
      status: c.status,
      wardId: c.wardId,
    })
  }

  for (const rel of relationships) {
    if (includedComplaints.has(rel.sourceComplaintId) && includedComplaints.has(rel.targetComplaintId)) {
      edges.push({
        id: rel.id,
        source: rel.sourceComplaintId,
        target: rel.targetComplaintId,
        type: rel.relationshipType,
        confidenceScore: rel.confidenceScore,
        confirmed: rel.reviewStatus === 'verified',
      })
    }
  }

  return { nodes, edges }
}

export function runRootCauseAnalysis(rawComplaints = [], config = DEFAULT_INTELLIGENCE_CONFIG) {
  const { normalizedComplaints, relationships } = detectComplaintRelationships(rawComplaints, config)
  const { rootCauses, recommendations } = generateRootCauseHypotheses(
    normalizedComplaints,
    relationships,
    config
  )
  const graph = buildIntelligenceGraph(normalizedComplaints, relationships, rootCauses)

  return {
    analyzedCount: normalizedComplaints.length,
    relationships,
    rootCauses,
    recommendations,
    graph,
    disclaimer: INTELLIGENCE_DISCLAIMER,
  }
}
