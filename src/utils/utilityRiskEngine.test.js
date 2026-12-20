import { describe, it, expect } from 'vitest'
import { classifyConflictRisk } from './utilityRiskEngine'
import { DEFAULT_RISK_CONFIG } from '@/config/undergroundUtilities'

describe('utilityRiskEngine', () => {
  it('classifies direct overlap with verified utility and conflicting depth as critical', () => {
    const result = classifyConflictRisk({
      utility: { verificationStatus: 'verified', estimatedDepthMeters: 1.5 },
      excavation: { plannedDepthMeters: 2.0 },
      spatial: { valid: true, intersects: true, distanceMeters: 0 },
      riskConfig: DEFAULT_RISK_CONFIG,
    })
    expect(result.riskLevel).toBe('critical')
    expect(result.depthAnalysis).toBe('conflicting')
    expect(result.reasons.length).toBeGreaterThan(0)
  })

  it('classifies direct overlap with unknown utility depth as high (never safe)', () => {
    const result = classifyConflictRisk({
      utility: { verificationStatus: 'verified', estimatedDepthMeters: null },
      excavation: { plannedDepthMeters: 2.0 },
      spatial: { valid: true, intersects: true, distanceMeters: 0 },
      riskConfig: DEFAULT_RISK_CONFIG,
    })
    expect(result.riskLevel).toBe('high')
    expect(result.depthAnalysis).toBe('missing_utility_depth')
  })

  it('classifies direct overlap with unknown excavation depth as high', () => {
    const result = classifyConflictRisk({
      utility: { verificationStatus: 'unverified', estimatedDepthMeters: 1.5 },
      excavation: { plannedDepthMeters: null },
      spatial: { valid: true, intersects: true, distanceMeters: 0 },
      riskConfig: DEFAULT_RISK_CONFIG,
    })
    expect(result.riskLevel).toBe('high')
    expect(result.depthAnalysis).toBe('missing_excavation_depth')
  })

  it('classifies utility within safety buffer as medium', () => {
    const result = classifyConflictRisk({
      utility: { verificationStatus: 'verified', estimatedDepthMeters: 2.0 },
      excavation: { plannedDepthMeters: 2.0 },
      spatial: { valid: true, intersects: false, distanceMeters: 4.0 },
      riskConfig: { ...DEFAULT_RISK_CONFIG, safetyBufferMeters: 5, highProximityMeters: 2 },
    })
    expect(result.riskLevel).toBe('medium')
  })

  it('classifies nearby utility beyond safety buffer as low', () => {
    const result = classifyConflictRisk({
      utility: { verificationStatus: 'verified', estimatedDepthMeters: 2.0 },
      excavation: { plannedDepthMeters: 1.0 },
      spatial: { valid: true, intersects: false, distanceMeters: 12.0 },
      riskConfig: DEFAULT_RISK_CONFIG,
    })
    expect(result.riskLevel).toBe('low')
  })

  it('classifies invalid geometry as needs_review', () => {
    const result = classifyConflictRisk({
      utility: {},
      excavation: {},
      spatial: { valid: false, intersects: false, distanceMeters: null, error: 'Unclosed polygon' },
      riskConfig: DEFAULT_RISK_CONFIG,
    })
    expect(result.riskLevel).toBe('needs_review')
  })
})
