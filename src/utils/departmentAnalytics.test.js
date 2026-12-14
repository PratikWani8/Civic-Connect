import { describe, expect, it } from 'vitest'
import {
  analyticsToCsv,
  buildResolutionTrends,
  calculateDepartmentAnalytics,
  filterAnalyticsComplaints,
} from './departmentAnalytics'

const records = [
  { id: '1', department: 'Roads', category: 'Potholes', ward: '1', status: 'Resolved', createdAt: '2026-01-05T00:00:00Z', resolvedAt: '2026-01-06T00:00:00Z' },
  { id: '2', department: 'Roads', category: 'Potholes', ward: '1', status: 'Pending', createdAt: '2026-01-06T00:00:00Z' },
  { id: '3', department: 'Water', category: 'Leakage', ward: '2', status: 'Reopened', createdAt: '2026-02-02T00:00:00Z', reopenedAt: '2026-02-04T00:00:00Z' },
]

describe('department analytics', () => {
  it('calculates available metrics and marks audit-dependent reopening metrics unavailable', () => {
    const result = calculateDepartmentAnalytics(records)
    expect(result.total).toBe(3)
    expect(result.resolved).toBe(1)
    expect(result.pending).toBe(2)
    expect(result.reopened).toBeNull()
    expect(result.resolutionRate).toBe(33.3)
    expect(result.reopenedRate).toBeNull()
    expect(result.averageResolutionHours).toBe(24)
    expect(result.departments).toHaveLength(2)
  })

  it('handles empty and incomplete datasets safely', () => {
    expect(calculateDepartmentAnalytics([]).resolutionRate).toBeNull()
    expect(calculateDepartmentAnalytics([null, {}, { status: 'Resolved' }]).averageResolutionHours).toBeNull()
  })

  it('filters by date, department and category', () => {
    expect(filterAnalyticsComplaints(records, {
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      department: 'Roads',
      category: 'Potholes',
    })).toHaveLength(2)
  })

  it('creates weekly and monthly trend buckets', () => {
    expect(buildResolutionTrends(records, 'monthly')).toEqual([
      { period: '2026-01', reported: 2, resolved: 1 },
      { period: '2026-02', reported: 1, resolved: 0 },
    ])
    expect(buildResolutionTrends(records, 'weekly').length).toBe(3)
  })

  it('exports escaped CSV and protects spreadsheet formulas', () => {
    const csv = analyticsToCsv([{ id: '=1+1', department: 'Roads, Water' }])
    expect(csv).toContain('"\'=1+1"')
    expect(csv).toContain('"Roads, Water"')
  })
})