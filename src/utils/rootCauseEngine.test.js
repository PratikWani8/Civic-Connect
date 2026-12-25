import { describe, it, expect } from 'vitest'
import {
  buildRelationshipKey,
  computeCategoryCompatibility,
  detectComplaintRelationships,
  runRootCauseAnalysis,
} from './rootCauseEngine'

describe('rootCauseEngine', () => {
  it('builds deterministic order-independent relationship keys', () => {
    expect(buildRelationshipKey('c-1', 'c-2')).toBe(buildRelationshipKey('c-2', 'c-1'))
  })

  it('scores compatible categories higher than unrelated categories', () => {
    expect(computeCategoryCompatibility('water', 'road')).toBe(0.8)
    expect(computeCategoryCompatibility('water', 'water')).toBe(1)
    expect(computeCategoryCompatibility('waste', 'streetlight')).toBe(0.1)
  })

  it('detects relationships and generates tentative root-cause hypotheses for nearby similar complaints', () => {
    const complaints = [
      {
        id: 'c-1',
        ticketId: 'CMP-2026-0001',
        title: 'Water pipe leakage on Main Road',
        description: 'Underground water pipe continuously leaking on the road near market.',
        category: 'water',
        department: 'Water Supply',
        latitude: 28.6139,
        longitude: 77.209,
        createdAt: '2026-12-10T10:00:00Z',
        status: 'pending',
      },
      {
        id: 'c-2',
        ticketId: 'CMP-2026-0002',
        title: 'Road damage near water leak',
        description: 'Water pipe leak causing road surface deterioration near market.',
        category: 'road',
        department: 'Public Works',
        latitude: 28.614,
        longitude: 77.2091,
        createdAt: '2026-12-12T10:00:00Z',
        status: 'pending',
      },
    ]

    const result = runRootCauseAnalysis(complaints)
    expect(result.relationships).toHaveLength(1)
    expect(result.rootCauses).toHaveLength(1)
    expect(result.rootCauses[0].status).toBe('suggested')
    expect(result.graph.nodes.length).toBe(3)
    expect(result.recommendations).toHaveLength(1)
  })

  it('does not connect unrelated distant complaints', () => {
    const complaints = [
      {
        id: 'c-a',
        title: 'Broken bench in park',
        category: 'bench',
        latitude: 28.6139,
        longitude: 77.209,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'c-b',
        title: 'Streetlight outage on highway',
        category: 'streetlight',
        latitude: 28.65,
        longitude: 77.25,
        createdAt: '2026-12-01T00:00:00Z',
      },
    ]

    const { relationships } = detectComplaintRelationships(complaints)
    expect(relationships).toHaveLength(0)
  })
})
