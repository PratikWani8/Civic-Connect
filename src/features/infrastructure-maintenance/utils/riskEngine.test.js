import { describe, it, expect } from 'vitest'
import {
  classifyRiskLevel,
  groupRecurringComplaints,
  calculateRiskScore,
  generateAssessmentsAndRecommendations,
} from './riskEngine'

describe('riskEngine', () => {
  it('classifies risk scores at boundary thresholds', () => {
    expect(classifyRiskLevel(0)).toBe('LOW')
    expect(classifyRiskLevel(29)).toBe('LOW')
    expect(classifyRiskLevel(30)).toBe('MODERATE')
    expect(classifyRiskLevel(59)).toBe('MODERATE')
    expect(classifyRiskLevel(60)).toBe('HIGH')
    expect(classifyRiskLevel(79)).toBe('HIGH')
    expect(classifyRiskLevel(80)).toBe('CRITICAL')
    expect(classifyRiskLevel(100)).toBe('CRITICAL')
  })

  it('excludes duplicate, merged, and invalid-coordinate complaints when grouping', () => {
    const groups = groupRecurringComplaints([
      { id: 'c-1', category: 'Road', latitude: 28.6139, longitude: 77.209 },
      { id: 'c-1', category: 'Road', latitude: 28.6139, longitude: 77.209 },
      { id: 'c-2', category: 'Road', latitude: 28.6139, longitude: 77.209, mergedInto: 'c-1' },
      { id: 'c-3', category: 'Road' }, // missing coords
      { id: 'c-4', category: 'Road', latitude: 28.614, longitude: 77.209 },
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].relatedComplaintIds).toEqual(['c-1', 'c-4'])
  })

  it('calculates explainable risk scores and marks missing factors unavailable', () => {
    const now = Date.parse('2026-12-25T00:00:00Z')
    const { assessments, recommendations } = generateAssessmentsAndRecommendations(
      [
        {
          id: 'c-1',
          category: 'Road Damage',
          department: 'Roads',
          status: 'resolved',
          priority: 'high',
          latitude: 28.6139,
          longitude: 77.209,
          createdAt: '2026-11-20T00:00:00Z',
        },
        {
          id: 'c-2',
          category: 'Road Damage',
          department: 'Roads',
          status: 'reopened',
          priority: 'critical',
          latitude: 28.614,
          longitude: 77.209,
          createdAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 'c-3',
          category: 'Road Damage',
          department: 'Roads',
          status: 'pending',
          priority: 'high',
          latitude: 28.614,
          longitude: 77.2091,
          createdAt: '2026-12-20T00:00:00Z',
        },
      ],
      { nowMs: now, minRecommendationRisk: 60 }
    )

    expect(assessments).toHaveLength(1)
    expect(assessments[0].riskScore).toBeGreaterThanOrEqual(60)
    expect(assessments[0].missingFactors).toContain('maintenanceHistory')
    expect(recommendations).toHaveLength(1)
  })

  it('keeps riskScore clamped within 0-100', () => {
    const scored = calculateRiskScore({
      category: 'road',
      categoryLabel: 'Road',
      complaints: [],
    })
    expect(scored.riskScore).toBeGreaterThanOrEqual(0)
    expect(scored.riskScore).toBeLessThanOrEqual(100)
  })
})
