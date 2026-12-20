import { describe, expect, it } from 'vitest'
import {
  STANDARD_DEPARTMENTS,
  calculateDepartmentScorecards,
  getBacklogTone,
  getSlaComplianceTone,
  getTurnaroundTone,
  normalizeAssignedDepartment,
  safeDivide,
} from './departmentScorecard'

const HOUR_MS = 3600000
const NOW_MS = new Date('2026-06-10T12:00:00Z').getTime()

describe('safeDivide', () => {
  it('guards against zero, negative, and non-finite denominators', () => {
    expect(safeDivide(10, 0)).toBeNull()
    expect(safeDivide(0, 0)).toBeNull()
    expect(safeDivide(10, -5)).toBeNull()
    expect(safeDivide(10, Number.NaN)).toBeNull()
    expect(safeDivide(10, Number.POSITIVE_INFINITY)).toBeNull()
    expect(safeDivide(Number.NaN, 2)).toBeNull()
  })

  it('divides valid positive denominators accurately', () => {
    expect(safeDivide(15, 3)).toBe(5)
    expect(safeDivide(0, 5)).toBe(0)
  })
})

describe('normalizeAssignedDepartment', () => {
  it('normalizes standard departments case-insensitively and ignores unassigned', () => {
    expect(normalizeAssignedDepartment('roads')).toBe('Roads')
    expect(normalizeAssignedDepartment('  public safety  ')).toBe('Public Safety')
    expect(normalizeAssignedDepartment('Horticulture')).toBe('Horticulture')
    expect(normalizeAssignedDepartment('')).toBeNull()
    expect(normalizeAssignedDepartment('   ')).toBeNull()
    expect(normalizeAssignedDepartment('Unassigned')).toBeNull()
    expect(normalizeAssignedDepartment(null)).toBeNull()
  })
})

describe('visual tone helpers', () => {
  it('maps SLA compliance percentages to color tones', () => {
    expect(getSlaComplianceTone(null)).toBe('neutral')
    expect(getSlaComplianceTone(Number.NaN)).toBe('neutral')
    expect(getSlaComplianceTone(92)).toBe('good')
    expect(getSlaComplianceTone(85)).toBe('good')
    expect(getSlaComplianceTone(72)).toBe('warning')
    expect(getSlaComplianceTone(65)).toBe('warning')
    expect(getSlaComplianceTone(40)).toBe('critical')
    expect(getSlaComplianceTone(0)).toBe('critical')
  })

  it('maps overdue backlog counts to color tones', () => {
    expect(getBacklogTone(0)).toBe('good')
    expect(getBacklogTone(1)).toBe('warning')
    expect(getBacklogTone(2)).toBe('warning')
    expect(getBacklogTone(3)).toBe('critical')
  })

  it('maps turnaround hours against SLA target with zero/null guards', () => {
    expect(getTurnaroundTone(null, 24)).toBe('neutral')
    expect(getTurnaroundTone(10, 0)).toBe('neutral')
    expect(getTurnaroundTone(10, 24)).toBe('good')
    expect(getTurnaroundTone(20, 24)).toBe('warning')
    expect(getTurnaroundTone(30, 24)).toBe('critical')
  })
})

describe('calculateDepartmentScorecards', () => {
  it('returns safe null averages and zero backlog when there are no complaints', () => {
    const { departments, summary } = calculateDepartmentScorecards([], NOW_MS)

    expect(summary).toEqual({
      totalAssigned: 0,
      totalResolved: 0,
      avgResolutionHours: null,
      slaComplianceRate: null,
      overdueBacklog: 0,
    })

    expect(departments).toHaveLength(STANDARD_DEPARTMENTS.length)
    for (const dept of departments) {
      expect(dept.totalAssigned).toBe(0)
      expect(dept.avgResolutionHours).toBeNull()
      expect(dept.slaComplianceRate).toBeNull()
      expect(dept.overdueBacklog).toBe(0)
      expect(dept.complianceTone).toBe('neutral')
      expect(dept.turnaroundTone).toBe('neutral')
      expect(dept.backlogTone).toBe('good')
    }
  })

  it('ignores unassigned complaints and handles invalid input safely', () => {
    const result = calculateDepartmentScorecards(
      [
        null,
        { id: 'u1', status: 'Pending', createdAt: NOW_MS - 10 * HOUR_MS },
        { id: 'u2', department: '', status: 'Resolved', createdAt: NOW_MS - 5 * HOUR_MS },
        { id: 'u3', department: 'Unassigned', status: 'Pending', createdAt: NOW_MS - 50 * HOUR_MS },
      ],
      NOW_MS
    )

    expect(result.summary.totalAssigned).toBe(0)
    expect(result.summary.slaComplianceRate).toBeNull()
    expect(result.summary.avgResolutionHours).toBeNull()
  })

  it('guards against division by zero when a department has only open complaints (0 resolved)', () => {
    const { departments } = calculateDepartmentScorecards(
      [
        {
          id: 'w1',
          department: 'Water',
          status: 'Pending',
          createdAt: NOW_MS - 5 * HOUR_MS, // within 24h SLA
        },
        {
          id: 'w2',
          department: 'Water',
          status: 'In Progress',
          createdAt: NOW_MS - 30 * HOUR_MS, // breached 24h SLA
        },
      ],
      NOW_MS
    )

    const water = departments.find((d) => d.department === 'Water')
    expect(water.totalAssigned).toBe(2)
    expect(water.resolvedCount).toBe(0)
    expect(water.avgResolutionHours).toBeNull()
    expect(water.turnaroundTone).toBe('neutral')
    expect(water.slaComplianceRate).toBe(50)
    expect(water.overdueBacklog).toBe(1)
    expect(water.complianceTone).toBe('critical')
    expect(water.backlogTone).toBe('warning')
  })

  it('calculates turnaround time, SLA compliance %, and overdue backlog accurately across departments', () => {
    const complaints = [
      // Roads (168h SLA): 2 resolved on-time (12h, 24h -> avg 18h), 1 active on-track -> 100% SLA, 0 overdue
      {
        id: 'r1',
        department: 'Roads',
        status: 'Resolved',
        createdAt: NOW_MS - 50 * HOUR_MS,
        resolvedAt: NOW_MS - 38 * HOUR_MS, // 12h
      },
      {
        id: 'r2',
        department: 'Roads',
        status: 'Resolved',
        createdAt: NOW_MS - 40 * HOUR_MS,
        resolvedAt: NOW_MS - 16 * HOUR_MS, // 24h
      },
      {
        id: 'r3',
        department: 'Roads',
        status: 'In Progress',
        createdAt: NOW_MS - 20 * HOUR_MS, // 20h < 168h
      },
      // Electricity (24h SLA): 1 resolved late (30h > 24h), 3 active overdue -> 0% SLA, 3 overdue
      {
        id: 'e1',
        department: 'Electricity',
        status: 'Resolved',
        createdAt: NOW_MS - 40 * HOUR_MS,
        resolvedAt: NOW_MS - 10 * HOUR_MS, // 30h > 24h
      },
      {
        id: 'e2',
        department: 'Electricity',
        status: 'Pending',
        createdAt: NOW_MS - 36 * HOUR_MS, // overdue
      },
      {
        id: 'e3',
        department: 'Electricity',
        status: 'Pending',
        createdAt: NOW_MS - 30 * HOUR_MS, // overdue
      },
      {
        id: 'e4',
        department: 'Electricity',
        status: 'Reopened',
        createdAt: NOW_MS - 28 * HOUR_MS, // overdue
      },
      // Paused complaint should NOT count as overdue backlog
      {
        id: 'e5',
        department: 'Electricity',
        status: 'Pending',
        createdAt: NOW_MS - 100 * HOUR_MS,
        slaPause: { isPaused: true },
      },
    ]

    const { departments, summary } = calculateDepartmentScorecards(complaints, NOW_MS)

    const roads = departments.find((d) => d.department === 'Roads')
    expect(roads.totalAssigned).toBe(3)
    expect(roads.avgResolutionHours).toBe(18)
    expect(roads.slaComplianceRate).toBe(100)
    expect(roads.overdueBacklog).toBe(0)
    expect(roads.complianceTone).toBe('good')
    expect(roads.turnaroundTone).toBe('good')
    expect(roads.backlogTone).toBe('good')

    const electricity = departments.find((d) => d.department === 'Electricity')
    expect(electricity.totalAssigned).toBe(5)
    expect(electricity.avgResolutionHours).toBe(30)
    expect(electricity.slaComplianceRate).toBe(20) // only e5 paused is compliant out of 5
    expect(electricity.overdueBacklog).toBe(3)
    expect(electricity.complianceTone).toBe('critical')
    expect(electricity.turnaroundTone).toBe('critical')
    expect(electricity.backlogTone).toBe('critical')

    expect(summary.totalAssigned).toBe(8)
    expect(summary.totalResolved).toBe(3)
    expect(summary.avgResolutionHours).toBe(22) // (12 + 24 + 30) / 3 = 22
    expect(summary.slaComplianceRate).toBe(50) // 4 / 8 = 50%
    expect(summary.overdueBacklog).toBe(3)
  })
})
