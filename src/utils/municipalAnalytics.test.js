import { expect, it } from 'vitest'
import { WARD_POLICY, validateWardPolicy } from '../config/wardScoring'
import { calculateWardHealthScorecards, filterComplaintsForAnalytics } from './wardHealthScorecard'
import { computeTransparencyMetrics } from './openDataScrubber'
import { analyticsCoverage, snapshotWindow, summarizeComplaints, coverageText } from './municipalAnalytics'

const now = Date.UTC(2026, 11, 10)
const hour = 3600000
const wards = [{ wardId: 'W1', wardName: 'Central' }, { wardId: 'W2', wardName: 'West' }]
const report = { wardId: 'W1', createdAt: now - 100 * hour, status: 'Resolved', department: 'Roads' }
const score = (items, policy) => calculateWardHealthScorecards(items, wards, {}, now, policy)

it.each([
  { version: '' }, { fallbackStars: 7 }, { resolutionPenalty: -1 }, { backlogLimit: 1.2 },
  { resolutionHours: Infinity }, { grades: [...WARD_POLICY.grades].reverse() },
  { grades: WARD_POLICY.grades.slice(0, 3) },
  { weights: { sla: 0.2, satisfaction: 0.3, resolution: 0.4 } },
])('rejects an invalid policy %j', changes => {
  expect(() => validateWardPolicy({ ...WARD_POLICY, ...changes })).toThrow()
})

it('uses the supplied version, inclusive grade thresholds and strict penalty thresholds', () => {
  const policy = { ...WARD_POLICY, version: '2.0', resolutionPenalty: 10 }
  const at = { ...report, resolvedAt: report.createdAt + 72 * hour, rating: 2.5 }
  const result = score([at], policy)
  expect(result).toEqual(score([at], policy))
  expect(result.wardScorecards[0]).toMatchObject({ healthScore: 85, healthGrade: 'A', policyVersion: '2.0' })
  expect(score([{ ...at, resolvedAt: at.resolvedAt + hour }], policy).wardScorecards[0].healthScore).toBe(75)
  const pending = { ...report, status: 'Pending', createdAt: now - hour }
  const backlog = n => score(Array(n).fill(pending)).wardScorecards[0].healthScore
  expect(backlog(15) - backlog(16)).toBe(5)
})

it('does not rank empty wards, assign unknown locations or fabricate observed ratings', () => {
  const result = score([{ ...report, wardId: 'invalid' }, report])
  expect(result.citywideSummary).toMatchObject({ unassignedCount: 1, scoredWardCount: 1 })
  expect(result.wardScorecards[0]).toMatchObject({ fallbackStars: 4, citizenSatisfactionStars: null })
  expect(result.wardScorecards[1].healthScore).toBeNull()
  expect(score([]).citywideSummary.citywideHealthScore).toBeNull()
  expect(filterComplaintsForAnalytics([report], { resolutionSpeed: 'fast' }, now)).toEqual([])
  expect(filterComplaintsForAnalytics([{}], { timeWindow: '30' }, now)).toEqual([])
})

it('weights actual complaint durations equally across departments and excludes missing dates', () => {
  const data = [1, 2, 9].map(hours => ({
    ...report, resolvedAt: report.createdAt + hours * hour,
    department: hours === 9 ? 'Water' : 'Roads',
  })).concat(report)
  const publicData = computeTransparencyMetrics(data, now)
  expect(publicData.avgCitywideResolutionHours).toBe(4)
  expect(publicData.scrubbedComplaints[0].createdAt).toBe(new Date(report.createdAt).toISOString())
  expect(score(data).citywideSummary.averageResolutionTimeHours).toBe(4)
  expect(summarizeComplaints(data, now)).toMatchObject({ resolved: 4, durationCount: 3, averageResolutionTimeHours: 4 })
})

it('distinguishes an exact window, an overflow row, and a cached snapshot', () => {
  const docs = Array.from({ length: 3 }, (_, id) => ({ id, data: () => report }))
  const { records, source } = snapshotWindow({ docs }, 2)
  expect(records).toHaveLength(2)
  const coverage = analyticsCoverage(source, 1, { timeWindow: '30', category: 'Water' }, '1.0')
  expect(coverage).toMatchObject({ status: 'Partial', limit: 2, evaluated: 1, period: 'Last 30 days' })
  expect(coverageText(coverage)).toContain('Water')
  expect(snapshotWindow({ docs }, 3).source.partial).toBe(false)
  expect(snapshotWindow({ docs, metadata: { fromCache: true } }, 5).source.partial).toBe(true)
})
