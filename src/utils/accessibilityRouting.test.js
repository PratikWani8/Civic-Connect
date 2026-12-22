import { describe, it, expect } from 'vitest'
import {
  distanceToRouteSegment,
  associateBarriersWithRoute,
  evaluateCandidateRoute,
  rankAccessibleRoutes,
  buildFallbackDirectEstimate,
} from './accessibilityRouting'

const ROUTE_A = {
  id: 'route-a',
  label: 'Route A (Main Rd)',
  distanceMeters: 400,
  durationSeconds: 320,
  geometry: {
    type: 'LineString',
    coordinates: [
      [77.209, 28.6139],
      [77.211, 28.6139],
    ],
  },
}

const ROUTE_B = {
  id: 'route-b',
  label: 'Route B (Side St)',
  distanceMeters: 520,
  durationSeconds: 420,
  geometry: {
    type: 'LineString',
    coordinates: [
      [77.209, 28.6139],
      [77.209, 28.6149],
      [77.211, 28.6149],
      [77.211, 28.6139],
    ],
  },
}

describe('accessibilityRouting', () => {
  it('computes distance from barrier to closest route segment', () => {
    const result = distanceToRouteSegment([77.21, 28.6139], ROUTE_A.geometry.coordinates)
    expect(result.distanceMeters).toBeLessThan(1)
    expect(result.segmentIndex).toBe(0)
  })

  it('associates nearby active barriers and ignores resolved or distant barriers', () => {
    const barriers = [
      {
        id: 'b-active',
        title: 'Blocked sidewalk',
        category: 'blocked_sidewalk',
        severity: 'critical',
        verificationStatus: 'verified',
        resolutionStatus: 'verified',
        location: { latitude: 28.61392, longitude: 77.21 },
      },
      {
        id: 'b-resolved',
        title: 'Old ramp issue',
        category: 'missing_ramp',
        severity: 'high',
        verificationStatus: 'verified',
        resolutionStatus: 'resolved',
        location: { latitude: 28.61392, longitude: 77.21 },
      },
      {
        id: 'b-far',
        title: 'Far barrier',
        category: 'stair_only',
        severity: 'high',
        verificationStatus: 'verified',
        resolutionStatus: 'reported',
        location: { latitude: 28.62, longitude: 77.22 },
      },
    ]

    const matched = associateBarriersWithRoute(ROUTE_A.geometry.coordinates, barriers, {
      proximityMeters: 25,
      preferences: { wheelchair: true },
    })

    expect(matched).toHaveLength(1)
    expect(matched[0].id).toBe('b-active')
  })

  it('never claims a route with zero reported barriers is guaranteed accessible', () => {
    const evaluated = evaluateCandidateRoute(ROUTE_B, [], { wheelchair: true })
    expect(evaluated.barrierCount).toBe(0)
    expect(evaluated.coverageStatus).toBe('no_reported_barriers')
    expect(evaluated.warnings.some((w) => w.includes('do not guarantee accessibility'))).toBe(true)
  })

  it('ranks alternative route ahead of obstructed route when wheelchair preference is enabled', () => {
    const barriers = [
      {
        id: 'b-1',
        title: 'Stairs only',
        category: 'stair_only',
        severity: 'critical',
        verificationStatus: 'verified',
        resolutionStatus: 'verified',
        location: { latitude: 28.6139, longitude: 77.21 },
      },
    ]

    const ranked = rankAccessibleRoutes([ROUTE_A, ROUTE_B], barriers, {
      wheelchair: true,
      avoidStairs: true,
      fewerBarriers: true,
    })

    expect(ranked[0].id).toBe('route-b')
    expect(ranked[1].id).toBe('route-a')
  })

  it('builds a clearly labeled fallback direct estimate when routing API is unavailable', () => {
    const fallback = buildFallbackDirectEstimate(
      { lat: 28.6139, lng: 77.209 },
      { lat: 28.6149, lng: 77.211 }
    )
    expect(fallback).not.toBeNull()
    expect(fallback.source).toBe('fallback_estimate')
    expect(fallback.distanceMeters).toBeGreaterThan(0)
  })
})
