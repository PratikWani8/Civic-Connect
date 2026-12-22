import { describe, it, expect } from 'vitest'
import {
  validateGeoJsonGeometry,
  analyzeGeometryRelationship,
  detectSpatialConflicts,
  buildConflictKey,
} from './utilityGeospatial'

const EXCAVATION_ZONE = {
  type: 'Polygon',
  coordinates: [
    [
      [77.209, 28.6139],
      [77.2092, 28.6139],
      [77.2092, 28.6141],
      [77.209, 28.6141],
      [77.209, 28.6139],
    ],
  ],
}

describe('utilityGeospatial', () => {
  it('validates valid Point, LineString, and closed Polygon GeoJSON', () => {
    expect(validateGeoJsonGeometry({ type: 'Point', coordinates: [77.209, 28.6139] }).valid).toBe(true)
    expect(
      validateGeoJsonGeometry({
        type: 'LineString',
        coordinates: [
          [77.209, 28.6139],
          [77.2095, 28.614],
        ],
      }).valid
    ).toBe(true)
    expect(validateGeoJsonGeometry(EXCAVATION_ZONE).valid).toBe(true)
  })

  it('rejects invalid GeoJSON and unclosed polygons', () => {
    expect(validateGeoJsonGeometry(null).valid).toBe(false)
    expect(validateGeoJsonGeometry({ type: 'Point', coordinates: [200, 95] }).valid).toBe(false)
    expect(
      validateGeoJsonGeometry({
        type: 'Polygon',
        coordinates: [
          [
            [77.209, 28.6139],
            [77.2092, 28.6139],
            [77.2092, 28.6141],
            [77.209, 28.6141],
          ],
        ],
      }).valid
    ).toBe(false)
  })

  it('detects intersecting LineString pipeline and Polygon excavation', () => {
    const pipeline = {
      type: 'LineString',
      coordinates: [
        [77.2089, 28.614],
        [77.2093, 28.614],
      ],
    }
    const result = analyzeGeometryRelationship(pipeline, EXCAVATION_ZONE)
    expect(result.valid).toBe(true)
    expect(result.intersects).toBe(true)
    expect(result.distanceMeters).toBe(0)
  })

  it('detects utilities within the configured safety buffer', () => {
    const nearbyPoint = {
      type: 'Point',
      coordinates: [77.20923, 28.614], // ~3m east of excavation boundary
    }
    const conflicts = detectSpatialConflicts(
      { id: 'exc-1', excavationCode: 'EXC-2026-0001', name: 'Road Trench', geometry: EXCAVATION_ZONE, plannedDepthMeters: 2 },
      [
        {
          id: 'utl-1',
          utilityCode: 'UTL-2026-0001',
          name: 'Water Main',
          category: 'water',
          ownerDepartment: 'Water Supply',
          verificationStatus: 'verified',
          estimatedDepthMeters: 2,
          geometry: nearbyPoint,
        },
      ],
      { safetyBufferMeters: 5, highProximityMeters: 2, depthClearanceMarginMeters: 0.5, lowProximityMeters: 15, categoryBufferOverrides: { water: 5 } }
    )
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].intersects).toBe(false)
    expect(conflicts[0].riskLevel).toBe('medium')
  })

  it('ignores non-intersecting utilities far outside proximity radius', () => {
    const farPoint = { type: 'Point', coordinates: [77.22, 28.62] }
    const conflicts = detectSpatialConflicts(
      { id: 'exc-1', geometry: EXCAVATION_ZONE, plannedDepthMeters: 2 },
      [{ id: 'utl-far', category: 'water', geometry: farPoint, verificationStatus: 'verified' }]
    )
    expect(conflicts).toHaveLength(0)
  })

  it('surfaces invalid utility geometry as needs_review instead of dropping silently', () => {
    const conflicts = detectSpatialConflicts(
      { id: 'exc-1', name: 'Test', geometry: EXCAVATION_ZONE, plannedDepthMeters: 2 },
      [{ id: 'utl-bad', name: 'Corrupt Utility', category: 'gas', geometry: { type: 'LineString', coordinates: [] } }]
    )
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].riskLevel).toBe('needs_review')
  })

  it('deduplicates repeated utility entries using deterministic conflictKey', () => {
    const key = buildConflictKey('exc-1', 'utl-1')
    expect(key).toBe('exc-1__utl-1')
    const utility = {
      id: 'utl-1',
      name: 'Gas Line',
      category: 'gas',
      ownerDepartment: 'Gas Distribution',
      verificationStatus: 'verified',
      estimatedDepthMeters: 1.5,
      geometry: { type: 'Point', coordinates: [77.2091, 28.614] },
    }
    const conflicts = detectSpatialConflicts(
      { id: 'exc-1', name: 'Trench', geometry: EXCAVATION_ZONE, plannedDepthMeters: 2 },
      [utility, utility]
    )
    expect(conflicts).toHaveLength(1)
  })
})
