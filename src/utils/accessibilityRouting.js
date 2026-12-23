import {
  ACCESSIBILITY_ROUTE_DISCLAIMER,
  BARRIER_CATEGORY_MAP,
  BARRIER_SEVERITY_MAP,
  DEFAULT_OSRM_FOOT_URL,
  DEFAULT_ROUTE_PROXIMITY_METERS,
} from '@/config/accessibility'
import { haversineDistanceMeters } from './utilityGeospatial'

function isValidLatLng(point) {
  return (
    point &&
    typeof point.lat === 'number' &&
    typeof point.lng === 'number' &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  )
}

function pointToSegmentDistanceMeters(pt, a, b) {
  const rad = Math.PI / 180
  const refLat = (a[1] + b[1]) / 2
  const refLon = (a[0] + b[0]) / 2
  const cosLat = Math.cos(refLat * rad)
  const R = 6371000

  const toXY = (coord) => [
    (coord[0] - refLon) * rad * R * cosLat,
    (coord[1] - refLat) * rad * R,
  ]

  const [px, py] = toXY(pt)
  const [ax, ay] = toXY(a)
  const [bx, by] = toXY(b)

  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return Math.hypot(px - ax, py - ay)

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/**
 * Finds the minimum distance (in meters) from a barrier [lng, lat] to a route LineString.
 * Returns both distance and the closest segment index.
 */
export function distanceToRouteSegment(barrierLngLat, routeCoordinates) {
  if (!Array.isArray(routeCoordinates) || routeCoordinates.length < 2) {
    return { distanceMeters: Infinity, segmentIndex: -1 }
  }

  let minDist = Infinity
  let bestSegment = -1

  for (let i = 0; i < routeCoordinates.length - 1; i++) {
    const d = pointToSegmentDistanceMeters(barrierLngLat, routeCoordinates[i], routeCoordinates[i + 1])
    if (d < minDist) {
      minDist = d
      bestSegment = i
    }
  }

  return { distanceMeters: minDist, segmentIndex: bestSegment }
}

/**
 * Associates active (non-resolved, non-rejected) barriers with a candidate pedestrian route.
 */
export function associateBarriersWithRoute(
  routeCoordinates,
  barriers = [],
  { proximityMeters = DEFAULT_ROUTE_PROXIMITY_METERS, preferences = {} } = {}
) {
  const matched = []

  for (const barrier of barriers) {
    if (!barrier) continue
    if (barrier.resolutionStatus === 'resolved' || barrier.resolutionStatus === 'rejected') {
      continue
    }
    const lat = barrier.location?.latitude
    const lng = barrier.location?.longitude
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue
    }

    const { distanceMeters, segmentIndex } = distanceToRouteSegment([lng, lat], routeCoordinates)
    if (distanceMeters > proximityMeters) continue

    const cat = BARRIER_CATEGORY_MAP[barrier.category] || BARRIER_CATEGORY_MAP.other
    const sev = BARRIER_SEVERITY_MAP[barrier.severity] || BARRIER_SEVERITY_MAP.medium
    const verificationMultiplier = barrier.verificationStatus === 'verified' ? 1.25 : 0.75

    let preferenceMultiplier = 1
    if (preferences.wheelchair && cat.wheelchairImpact >= 2) preferenceMultiplier += 0.5
    if (preferences.avoidStairs && cat.stairImpact >= 2) preferenceMultiplier += 0.8
    if (preferences.avoidObstructions && cat.obstructionImpact >= 2) preferenceMultiplier += 0.5

    const penaltyScore = Math.round(sev.weight * verificationMultiplier * preferenceMultiplier)

    matched.push({
      id: barrier.id,
      title: barrier.title,
      category: barrier.category,
      categoryLabel: cat.label,
      severity: barrier.severity,
      verificationStatus: barrier.verificationStatus || 'pending',
      distanceMeters: Math.round(distanceMeters * 10) / 10,
      segmentIndex,
      penaltyScore,
    })
  }

  return matched.sort((a, b) => b.penaltyScore - a.penaltyScore)
}

/**
 * Evaluates a candidate route against reported barriers and user accessibility preferences.
 * Never claims a route is guaranteed wheelchair-accessible.
 */
export function evaluateCandidateRoute(
  route,
  barriers = [],
  preferences = {},
  proximityMeters = DEFAULT_ROUTE_PROXIMITY_METERS
) {
  const coordinates = route.geometry?.coordinates || []
  const associatedBarriers = associateBarriersWithRoute(coordinates, barriers, {
    proximityMeters,
    preferences,
  })

  const totalPenalty = associatedBarriers.reduce((sum, b) => sum + b.penaltyScore, 0)
  const verifiedCount = associatedBarriers.filter((b) => b.verificationStatus === 'verified').length
  const unverifiedCount = associatedBarriers.length - verifiedCount
  const uniqueCategories = [...new Set(associatedBarriers.map((b) => b.categoryLabel))]

  const warnings = []
  if (associatedBarriers.some((b) => b.severity === 'critical' && b.verificationStatus === 'verified')) {
    warnings.push('Contains a verified critical accessibility barrier.')
  }
  if (preferences.avoidStairs && associatedBarriers.some((b) => b.category === 'stair_only')) {
    warnings.push('Route passes near a reported stair-only segment.')
  }
  if (unverifiedCount > 0) {
    warnings.push(`${unverifiedCount} nearby barrier report(s) are unverified.`)
  }
  if (associatedBarriers.length === 0) {
    warnings.push(
      'No barriers reported along this route — missing reports do not guarantee accessibility.'
    )
  }

  const coverageStatus =
    associatedBarriers.length === 0
      ? 'no_reported_barriers'
      : unverifiedCount === associatedBarriers.length
        ? 'incomplete_info'
        : 'barriers_reported'

  const compatibilityScore = Math.max(0, 100 - totalPenalty)

  return {
    id: route.id,
    label: route.label || 'Candidate Route',
    source: route.source || 'osrm',
    distanceMeters: Math.round(route.distanceMeters || 0),
    durationSeconds: Math.round(route.durationSeconds || 0),
    geometry: route.geometry,
    barrierCount: associatedBarriers.length,
    verifiedBarrierCount: verifiedCount,
    unverifiedBarrierCount: unverifiedCount,
    barrierCategories: uniqueCategories,
    barriers: associatedBarriers,
    penaltyScore: totalPenalty,
    compatibilityScore,
    coverageStatus,
    warnings,
    disclaimer: ACCESSIBILITY_ROUTE_DISCLAIMER,
  }
}

/**
 * Fetches candidate pedestrian routes from OSRM (with alternatives).
 * Throws a descriptive error if the external service is unavailable.
 */
export async function fetchPedestrianRoutes(origin, destination, { timeoutMs = 8000 } = {}) {
  if (!isValidLatLng(origin) || !isValidLatLng(destination)) {
    throw new Error('Please select valid starting and destination coordinates.')
  }

  const coords = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`
  const url = `${DEFAULT_OSRM_FOOT_URL}/${coords}?overview=full&geometries=geojson&alternatives=true`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) {
      throw new Error(`Routing service responded with HTTP ${response.status}.`)
    }
    const data = await response.json()
    if (!Array.isArray(data.routes) || data.routes.length === 0) {
      throw new Error('No pedestrian routes found between the selected points.')
    }

    return data.routes.map((r, idx) => ({
      id: `route-${idx + 1}`,
      label: idx === 0 ? 'Primary Walking Route' : `Alternative Route ${idx}`,
      source: 'osrm',
      distanceMeters: r.distance,
      durationSeconds: r.duration,
      geometry: r.geometry,
    }))
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Evaluates and ranks candidate routes by barrier penalty (lower is better),
 * then by walking distance.
 */
export function rankAccessibleRoutes(candidateRoutes, barriers = [], preferences = {}) {
  const evaluated = candidateRoutes.map((route) =>
    evaluateCandidateRoute(route, barriers, preferences)
  )

  return evaluated.sort((a, b) => {
    if (preferences.fewerBarriers || preferences.wheelchair || preferences.avoidStairs || preferences.avoidObstructions) {
      if (a.penaltyScore !== b.penaltyScore) return a.penaltyScore - b.penaltyScore
    }
    return a.distanceMeters - b.distanceMeters
  })
}

/**
 * Lightweight straight-line estimate when external routing API is unreachable.
 * Clearly labeled as a fallback — never presented as a true pedestrian path.
 */
export function buildFallbackDirectEstimate(origin, destination) {
  if (!isValidLatLng(origin) || !isValidLatLng(destination)) return null
  const dist = haversineDistanceMeters([origin.lng, origin.lat], [destination.lng, destination.lat])
  return {
    id: 'fallback-direct',
    label: 'Direct Line Estimate (Routing API Unavailable)',
    source: 'fallback_estimate',
    distanceMeters: Math.round(dist),
    durationSeconds: Math.round(dist / 1.2), // ~1.2 m/s conservative walking pace
    geometry: {
      type: 'LineString',
      coordinates: [
        [origin.lng, origin.lat],
        [destination.lng, destination.lat],
      ],
    },
  }
}
