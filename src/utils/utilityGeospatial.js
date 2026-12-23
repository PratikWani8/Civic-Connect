import { DEFAULT_RISK_CONFIG } from '@/config/undergroundUtilities'
import { classifyConflictRisk } from './utilityRiskEngine'

const EARTH_RADIUS_METERS = 6371000
const DEG_TO_RAD = Math.PI / 180

function isValidCoordinate(coord) {
  return (
    Array.isArray(coord) &&
    coord.length >= 2 &&
    typeof coord[0] === 'number' &&
    typeof coord[1] === 'number' &&
    Number.isFinite(coord[0]) &&
    Number.isFinite(coord[1]) &&
    coord[0] >= -180 &&
    coord[0] <= 180 &&
    coord[1] >= -90 &&
    coord[1] <= 90
  )
}

export function validateGeoJsonGeometry(geometry) {
  if (!geometry || typeof geometry !== 'object') {
    return { valid: false, error: 'Geometry is required and must be a valid GeoJSON object.' }
  }

  const { type, coordinates } = geometry
  if (!type || !Array.isArray(coordinates)) {
    return { valid: false, error: 'Geometry must include a valid type and coordinates array.' }
  }

  switch (type) {
    case 'Point':
      if (!isValidCoordinate(coordinates)) {
        return { valid: false, error: 'Point coordinates must be [longitude, latitude] within valid bounds.' }
      }
      return { valid: true, error: null }

    case 'LineString':
      if (coordinates.length < 2 || !coordinates.every(isValidCoordinate)) {
        return { valid: false, error: 'LineString must contain at least 2 valid [lng, lat] coordinates.' }
      }
      return { valid: true, error: null }

    case 'Polygon': {
      if (coordinates.length < 1 || !Array.isArray(coordinates[0])) {
        return { valid: false, error: 'Polygon must contain at least one linear ring.' }
      }
      for (const ring of coordinates) {
        if (!Array.isArray(ring) || ring.length < 4 || !ring.every(isValidCoordinate)) {
          return { valid: false, error: 'Each Polygon ring must have at least 4 valid [lng, lat] coordinates.' }
        }
        const first = ring[0]
        const last = ring[ring.length - 1]
        if (first[0] !== last[0] || first[1] !== last[1]) {
          return { valid: false, error: 'Polygon ring must be closed (first and last coordinates must match).' }
        }
      }
      return { valid: true, error: null }
    }

    default:
      return { valid: false, error: `Unsupported GeoJSON geometry type: ${type}` }
  }
}

export function haversineDistanceMeters(a, b) {
  const lat1 = a[1] * DEG_TO_RAD
  const lat2 = b[1] * DEG_TO_RAD
  const dLat = (b[1] - a[1]) * DEG_TO_RAD
  const dLon = (b[0] - a[0]) * DEG_TO_RAD

  const sinLat = Math.sin(dLat / 2)
  const sinLon = Math.sin(dLon / 2)
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)))
}

function toLocalMeters(point, refLat, refLon) {
  const cosLat = Math.cos(refLat * DEG_TO_RAD)
  return [
    (point[0] - refLon) * DEG_TO_RAD * EARTH_RADIUS_METERS * cosLat,
    (point[1] - refLat) * DEG_TO_RAD * EARTH_RADIUS_METERS,
  ]
}

function pointToSegmentDistanceMeters(p, a, b) {
  const refLat = (a[1] + b[1]) / 2
  const refLon = (a[0] + b[0]) / 2
  const [px, py] = toLocalMeters(p, refLat, refLon)
  const [ax, ay] = toLocalMeters(a, refLat, refLon)
  const [bx, by] = toLocalMeters(b, refLat, refLon)

  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return Math.hypot(px - ax, py - ay)

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function orientation(a, b, c) {
  return (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1])
}

function onSegment(a, b, c) {
  return (
    Math.min(a[0], c[0]) - 1e-12 <= b[0] &&
    b[0] <= Math.max(a[0], c[0]) + 1e-12 &&
    Math.min(a[1], c[1]) - 1e-12 <= b[1] &&
    b[1] <= Math.max(a[1], c[1]) + 1e-12
  )
}

export function segmentsIntersect(a, b, c, d) {
  const o1 = orientation(a, b, c)
  const o2 = orientation(a, b, d)
  const o3 = orientation(c, d, a)
  const o4 = orientation(c, d, b)

  if (Math.abs(o1) < 1e-12 && onSegment(a, c, b)) return true
  if (Math.abs(o2) < 1e-12 && onSegment(a, d, b)) return true
  if (Math.abs(o3) < 1e-12 && onSegment(c, a, d)) return true
  if (Math.abs(o4) < 1e-12 && onSegment(c, b, d)) return true

  return (o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0)
}

export function segmentToSegmentDistanceMeters(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0
  return Math.min(
    pointToSegmentDistanceMeters(a, c, d),
    pointToSegmentDistanceMeters(b, c, d),
    pointToSegmentDistanceMeters(c, a, b),
    pointToSegmentDistanceMeters(d, a, b)
  )
}

export function pointInPolygon(point, polygonCoords) {
  const ring = polygonCoords[0]
  if (!Array.isArray(ring) || ring.length < 4) return false

  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]

    const intersect =
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function getEdges(ring) {
  const edges = []
  for (let i = 0; i < ring.length - 1; i++) {
    edges.push([ring[i], ring[i + 1]])
  }
  return edges
}

export function getGeometryCenter(geometry) {
  const validation = validateGeoJsonGeometry(geometry)
  if (!validation.valid) return null

  if (geometry.type === 'Point') {
    return [geometry.coordinates[1], geometry.coordinates[0]]
  }

  const points =
    geometry.type === 'LineString' ? geometry.coordinates : geometry.coordinates[0]
  const sum = points.reduce(
    (acc, coord) => ({ lat: acc.lat + coord[1], lng: acc.lng + coord[0] }),
    { lat: 0, lng: 0 }
  )
  return [sum.lat / points.length, sum.lng / points.length]
}

export function analyzeGeometryRelationship(utilityGeometry, excavationGeometry) {
  const uValid = validateGeoJsonGeometry(utilityGeometry)
  const eValid = validateGeoJsonGeometry(excavationGeometry)

  if (!uValid.valid || !eValid.valid) {
    return {
      valid: false,
      intersects: false,
      distanceMeters: null,
      relationship: 'invalid_geometry',
      error: !uValid.valid ? uValid.error : eValid.error,
    }
  }

  // Normalize excavation to polygon-like or line/point
  const uType = utilityGeometry.type
  const eType = excavationGeometry.type

  // Point utility vs Polygon excavation
  if (uType === 'Point' && eType === 'Polygon') {
    const inside = pointInPolygon(utilityGeometry.coordinates, excavationGeometry.coordinates)
    if (inside) {
      return { valid: true, intersects: true, distanceMeters: 0, relationship: 'point_inside_polygon' }
    }
    const edges = getEdges(excavationGeometry.coordinates[0])
    const dist = Math.min(
      ...edges.map(([a, b]) => pointToSegmentDistanceMeters(utilityGeometry.coordinates, a, b))
    )
    return { valid: true, intersects: false, distanceMeters: dist, relationship: 'point_outside_polygon' }
  }

  // LineString utility vs Polygon excavation
  if (uType === 'LineString' && eType === 'Polygon') {
    const uCoords = utilityGeometry.coordinates
    const eEdges = getEdges(excavationGeometry.coordinates[0])

    for (const pt of uCoords) {
      if (pointInPolygon(pt, excavationGeometry.coordinates)) {
        return { valid: true, intersects: true, distanceMeters: 0, relationship: 'line_intersects_polygon' }
      }
    }

    const uEdges = getEdges(uCoords)
    for (const [ua, ub] of uEdges) {
      for (const [ea, eb] of eEdges) {
        if (segmentsIntersect(ua, ub, ea, eb)) {
          return { valid: true, intersects: true, distanceMeters: 0, relationship: 'line_intersects_polygon' }
        }
      }
    }

    let minDist = Infinity
    for (const [ua, ub] of uEdges) {
      for (const [ea, eb] of eEdges) {
        const d = segmentToSegmentDistanceMeters(ua, ub, ea, eb)
        if (d < minDist) minDist = d
      }
    }
    return { valid: true, intersects: false, distanceMeters: minDist, relationship: 'line_near_polygon' }
  }

  // Polygon utility vs Polygon excavation
  if (uType === 'Polygon' && eType === 'Polygon') {
    const uRing = utilityGeometry.coordinates[0]
    const eRing = excavationGeometry.coordinates[0]

    for (const pt of uRing) {
      if (pointInPolygon(pt, excavationGeometry.coordinates)) {
        return { valid: true, intersects: true, distanceMeters: 0, relationship: 'polygon_intersects_polygon' }
      }
    }
    for (const pt of eRing) {
      if (pointInPolygon(pt, utilityGeometry.coordinates)) {
        return { valid: true, intersects: true, distanceMeters: 0, relationship: 'polygon_intersects_polygon' }
      }
    }

    const uEdges = getEdges(uRing)
    const eEdges = getEdges(eRing)
    let minDist = Infinity
    for (const [ua, ub] of uEdges) {
      for (const [ea, eb] of eEdges) {
        const d = segmentToSegmentDistanceMeters(ua, ub, ea, eb)
        if (d < minDist) minDist = d
      }
    }
    return {
      valid: true,
      intersects: minDist === 0,
      distanceMeters: minDist,
      relationship: minDist === 0 ? 'polygon_intersects_polygon' : 'polygon_near_polygon',
    }
  }

  // Fallback Point vs Point / LineString
  if (uType === 'Point' && eType === 'Point') {
    const dist = haversineDistanceMeters(utilityGeometry.coordinates, excavationGeometry.coordinates)
    return { valid: true, intersects: dist === 0, distanceMeters: dist, relationship: 'point_to_point' }
  }

  return {
    valid: true,
    intersects: false,
    distanceMeters: null,
    relationship: 'unsupported_pair',
  }
}

export function buildConflictKey(excavationId, utilityId) {
  return `${String(excavationId).trim()}__${String(utilityId).trim()}`
}

export function detectSpatialConflicts(excavation, utilities, riskConfig = DEFAULT_RISK_CONFIG) {
  if (!excavation || !Array.isArray(utilities)) return []

  const eValid = validateGeoJsonGeometry(excavation.geometry)
  if (!eValid.valid) {
    return []
  }

  const baseBuffer = Number(riskConfig?.safetyBufferMeters ?? DEFAULT_RISK_CONFIG.safetyBufferMeters)
  const lowRadius = Number(riskConfig?.lowProximityMeters ?? DEFAULT_RISK_CONFIG.lowProximityMeters)
  const overrides = riskConfig?.categoryBufferOverrides ?? DEFAULT_RISK_CONFIG.categoryBufferOverrides

  const conflicts = []
  const seenKeys = new Set()

  for (const utility of utilities) {
    if (!utility || !utility.id) continue
    const conflictKey = buildConflictKey(excavation.id || excavation.excavationCode || 'excavation', utility.id)
    if (seenKeys.has(conflictKey)) continue

    const categoryBuffer = Number(overrides?.[utility.category] ?? baseBuffer)
    const effectiveBuffer = Number.isFinite(categoryBuffer) ? categoryBuffer : baseBuffer
    const analysisCutoff = Math.max(effectiveBuffer, lowRadius)

    const spatial = analyzeGeometryRelationship(utility.geometry, excavation.geometry)

    if (!spatial.valid) {
      // Surface invalid utility geometry as needs_review instead of silently ignoring
      seenKeys.add(conflictKey)
      const classification = classifyConflictRisk({
        utility,
        excavation,
        spatial,
        riskConfig: { ...riskConfig, safetyBufferMeters: effectiveBuffer },
      })
      conflicts.push({
        conflictKey,
        excavationId: excavation.id,
        excavationCode: excavation.excavationCode || excavation.id,
        excavationName: excavation.name || 'Unnamed Excavation',
        utilityId: utility.id,
        utilityCode: utility.utilityCode || utility.id,
        utilityName: utility.name || 'Unnamed Utility',
        utilityCategory: utility.category || 'other',
        department: utility.ownerDepartment || excavation.department || 'Unassigned',
        verificationStatus: utility.verificationStatus || 'unverified',
        distanceMeters: null,
        intersects: false,
        relationship: spatial.relationship,
        safetyBufferMeters: effectiveBuffer,
        riskLevel: classification.riskLevel,
        reasons: classification.reasons,
        depthAnalysis: classification.depthAnalysis,
        disclaimer: classification.disclaimer,
      })
      continue
    }

    if (!spatial.intersects && (spatial.distanceMeters === null || spatial.distanceMeters > analysisCutoff)) {
      continue
    }

    seenKeys.add(conflictKey)
    const classification = classifyConflictRisk({
      utility,
      excavation,
      spatial,
      riskConfig: { ...riskConfig, safetyBufferMeters: effectiveBuffer },
    })

    conflicts.push({
      conflictKey,
      excavationId: excavation.id,
      excavationCode: excavation.excavationCode || excavation.id,
      excavationName: excavation.name || 'Unnamed Excavation',
      utilityId: utility.id,
      utilityCode: utility.utilityCode || utility.id,
      utilityName: utility.name || 'Unnamed Utility',
      utilityCategory: utility.category || 'other',
      department: utility.ownerDepartment || excavation.department || 'Unassigned',
      verificationStatus: utility.verificationStatus || 'unverified',
      distanceMeters:
        typeof spatial.distanceMeters === 'number'
          ? Math.round(spatial.distanceMeters * 100) / 100
          : null,
      intersects: Boolean(spatial.intersects),
      relationship: spatial.relationship,
      safetyBufferMeters: effectiveBuffer,
      riskLevel: classification.riskLevel,
      reasons: classification.reasons,
      depthAnalysis: classification.depthAnalysis,
      disclaimer: classification.disclaimer,
    })
  }

  return conflicts
}
