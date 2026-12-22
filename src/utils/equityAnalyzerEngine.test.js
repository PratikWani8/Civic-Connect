import { describe, it, expect } from 'vitest'
import {
  aggregateWardMetrics,
  calculateWardEquityScore,
  detectUnderservedWard,
  generateRecommendations,
} from './equityAnalyzerEngine'

const TEST_WARDS = [
  { wardId: 'WARD-01', wardName: 'Ward 01', zoneName: 'Zone A' },
  { wardId: 'WARD-02', wardName: 'Ward 02', zoneName: 'Zone B' },
]

describe('equityAnalyzerEngine', () => {
  it('aggregates complaints by ward and deduplicates repeated IDs', () => {
    const now = Date.parse('2026-12-20T00:00:00Z')
    const complaints = [
      {
        id: 'c-1',
        wardId: 'WARD-01',
        category: 'Drainage',
        department: 'Drainage',
        status: 'resolved',
        createdAt: '2026-12-10T00:00:00Z',
        resolvedAt: '2026-12-11T00:00:00Z',
      },
      {
        id: 'c-1', // duplicate
        wardId: 'WARD-01',
        category: 'Drainage',
        status: 'resolved',
        createdAt: '2026-12-10T00:00:00Z',
        resolvedAt: '2026-12-11T00:00:00Z',
      },
      {
        id: 'c-2',
        wardId: 'WARD-01',
        category: 'Drainage',
        department: 'Drainage',
        status: 'pending',
        createdAt: '2026-12-15T00:00:00Z',
      },
    ]

    const { wardMetrics } = aggregateWardMetrics(complaints, { wards: TEST_WARDS, nowMs: now })
    const w1 = wardMetrics.find((w) => w.wardId === 'WARD-01')
    expect(w1.totalComplaints).toBe(2)
    expect(w1.resolvedComplaints).toBe(1)
    expect(w1.pendingComplaints).toBe(1)
    expect(w1.resolutionRate).toBe(50)
    expect(w1.avgResolutionHours).toBe(24)
  })

  it('returns null equity score when a ward has no complaint data', () => {
    const result = calculateWardEquityScore({
      wardId: 'WARD-02',
      totalComplaints: 0,
      dataSufficient: false,
    })
    expect(result.score).toBeNull()
    expect(result.missingIndicators.length).toBeGreaterThan(0)
  })

  it('never flags a ward as underserved based on low complaint volume alone', () => {
    const result = detectUnderservedWard({
      wardId: 'WARD-02',
      totalComplaints: 1,
      resolutionRate: 0,
      slaCompliance: 0,
      backlogRate: 100,
      avgResolutionHours: 200,
    })
    expect(result.isFlagged).toBe(false)
    expect(result.status).toBe('insufficient_data')
  })

  it('flags a ward when multiple service indicators breach thresholds and generates recommendations', () => {
    const metric = {
      wardId: 'WARD-01',
      wardName: 'Ward 01',
      totalComplaints: 10,
      resolutionRate: 40,
      slaCompliance: 50,
      backlogRate: 60,
      avgResolutionHours: 120,
      categoryCounts: { Drainage: 6, Roads: 4 },
      departments: ['Drainage'],
    }
    const underserved = detectUnderservedWard(metric)
    expect(underserved.isFlagged).toBe(true)
    expect(underserved.triggeredIndicators.length).toBeGreaterThanOrEqual(2)

    const recs = generateRecommendations([{ ...metric, underserved }])
    expect(recs).toHaveLength(1)
    expect(recs[0].priority).toBe('high')
    expect(recs[0].wardId).toBe('WARD-01')
  })
})
