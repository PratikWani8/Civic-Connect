import { describe, expect, it } from 'vitest'
import {
  getComplaintWorkloadPoints,
  getDepartmentRecommendation,
  getDepartmentWorkload,
} from './departmentWorkload'

const NOW = new Date('2026-12-08T12:00:00Z').getTime()

describe('getDepartmentWorkload', () => {
  it('counts open tickets and calculates severity and age weighted scores', () => {
    const result = getDepartmentWorkload([
      { department: 'Roads', status: 'Pending', severity: 'Urgent', createdAt: NOW - 48 * 3600000 },
      { department: 'Roads', status: 'In Progress', severity: 'Low', createdAt: NOW },
      { department: 'Water', status: 'Reopened', severity: 'High', createdAt: NOW },
    ], { nowMs: NOW })

    expect(result[0]).toMatchObject({
      department: 'Roads',
      count: 2,
      workloadScore: 9,
      highSeverityCount: 1,
      agingCount: 1,
    })
    expect(result[1].workloadScore).toBe(3)
  })

  it('excludes resolved, rejected and unassigned complaints', () => {
    expect(getDepartmentWorkload([
      { department: 'Roads', status: 'Resolved' },
      { department: 'Roads', status: 'Rejected' },
      { department: '', status: 'Pending' },
      { status: 'In Progress' },
    ])).toEqual([])
  })

  it('supports configurable capacity thresholds', () => {
    const complaints = Array.from({ length: 3 }, () => ({
      department: 'Water',
      status: 'Pending',
      severity: 'Low',
    }))

    expect(getDepartmentWorkload(complaints, { threshold: 2 })[0].isOverCapacity).toBe(true)
    expect(getDepartmentWorkload(complaints, { threshold: 3 })[0].isOverCapacity).toBe(false)
  })

  it('maps complaint categories to recommended departments', () => {
    expect(getDepartmentRecommendation('Water Leakage').department).toBe('Water')
    expect(getDepartmentRecommendation('Potholes & Road Damage').department).toBe('Roads')
    expect(getDepartmentRecommendation('Other')).toBeNull()
  })

  it('adds an age component to complaint workload points', () => {
    expect(getComplaintWorkloadPoints({
      severity: 'High',
      createdAt: NOW - 48 * 3600000,
    }, NOW).totalPoints).toBe(5)
  })
})
