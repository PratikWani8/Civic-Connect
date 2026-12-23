import { describe, expect, it } from 'vitest'
import {
  generateAssetId,
  validateAssetInput,
  filterAssets,
  summarizeAssetLifecycle,
} from '@/utils/municipalAssets'
import {
  DEPENDENCY_TYPES,
  validateNewDependency,
  evaluateDependencyState,
  topologicalOrder,
} from '@/utils/dependencyGraph'
import {
  HANDOVER_STATUSES,
  validateHandoverInput,
  canTransitionHandover,
  buildHandoverRecord,
} from '@/utils/shiftHandover'
import {
  buildMaintenanceIdempotencyKey,
  computeNextDueDate,
  generateMaintenanceRecommendations,
} from '@/utils/preventiveMaintenance'

describe('municipalAssets', () => {
  it('generates formatted asset IDs', () => {
    const id = generateAssetId('Streetlight', new Date(2026, 11, 20))
    expect(id).toMatch(/^STR-202612-[A-F0-9]{4}$/)
  })

  it('validates asset inputs', () => {
    expect(validateAssetInput({ name: 'Lamp 1', category: 'Streetlight' }).valid).toBe(true)
    expect(validateAssetInput({ name: '', category: 'Streetlight' }).valid).toBe(false)
    expect(validateAssetInput({ name: 'Lamp 1', category: 'Invalid' }).valid).toBe(false)
    expect(validateAssetInput({ name: 'Lamp 1', category: 'Streetlight', latitude: 99 }).valid).toBe(false)
  })

  it('filters assets and summarizes lifecycle', () => {
    const assets = [
      { id: '1', assetId: 'STR-1', name: 'MG Road Lamp', category: 'Streetlight', status: 'Active', condition: 'Poor', wardId: 'W1', linkedComplaintIds: ['c1', 'c2', 'c3'], repairHistory: [{ date: '2026-01-01' }] },
      { id: '2', assetId: 'ROD-1', name: 'Main Ave', category: 'Road', status: 'Archived', condition: 'Good', wardId: 'W2' },
    ]
    expect(filterAssets(assets, { search: 'mg road' })).toHaveLength(1)
    expect(filterAssets(assets, { category: 'Road' })).toHaveLength(1)
    const summary = summarizeAssetLifecycle(assets[0])
    expect(summary.complaintCount).toBe(3)
    expect(summary.repairCount).toBe(1)
    expect(summary.needsAttention).toBe(true)
  })
})

describe('dependencyGraph', () => {
  it('rejects self-referencing and circular dependencies', () => {
    expect(
      validateNewDependency([], { sourceId: 'A', targetId: 'A', type: DEPENDENCY_TYPES.DEPENDS_ON }).code
    ).toBe('SELF_DEPENDENCY')

    const edges = [
      { sourceId: 'B', targetId: 'A', type: DEPENDENCY_TYPES.DEPENDS_ON },
      { sourceId: 'C', targetId: 'B', type: DEPENDENCY_TYPES.DEPENDS_ON },
    ]
    const cycle = validateNewDependency(edges, { sourceId: 'A', targetId: 'C', type: DEPENDENCY_TYPES.DEPENDS_ON })
    expect(cycle.valid).toBe(false)
    expect(cycle.code).toBe('CYCLE_DETECTED')

    const related = validateNewDependency(edges, { sourceId: 'A', targetId: 'C', type: DEPENDENCY_TYPES.RELATED_TO })
    expect(related.valid).toBe(true)
  })

  it('evaluates blocked/actionable status and topological order', () => {
    const edges = [{ sourceId: 'B', targetId: 'A', type: DEPENDENCY_TYPES.DEPENDS_ON }]
    expect(evaluateDependencyState('B', edges, { A: 'Pending', B: 'Pending' }).isBlocked).toBe(true)
    expect(evaluateDependencyState('B', edges, { A: 'Resolved', B: 'Pending' }).actionable).toBe(true)

    const topo = topologicalOrder(['A', 'B'], edges)
    expect(topo.hasCycle).toBe(false)
    expect(topo.order).toEqual(['A', 'B'])
  })
})

describe('shiftHandover', () => {
  it('validates handover inputs and guards state transitions', () => {
    expect(
      validateHandoverInput({
        outgoingOfficerId: 'o1',
        receivingOfficerId: 'o1',
        workOrderIds: ['w1'],
        progressSummary: 'Done half',
      }).valid
    ).toBe(false)

    const record = buildHandoverRecord({
      outgoingOfficerId: 'o1',
      receivingOfficerId: 'o2',
      workOrderIds: ['w1', 'w1'],
      progressSummary: 'In progress',
    })
    expect(record.workOrderIds).toEqual(['w1'])
    expect(record.status).toBe(HANDOVER_STATUSES.PENDING)

    expect(canTransitionHandover(HANDOVER_STATUSES.PENDING, HANDOVER_STATUSES.ACCEPTED)).toBe(true)
    expect(canTransitionHandover(HANDOVER_STATUSES.ACCEPTED, HANDOVER_STATUSES.REJECTED)).toBe(false)
  })
})

describe('preventiveMaintenance', () => {
  it('generates deterministic idempotency keys and recommendations', () => {
    expect(buildMaintenanceIdempotencyKey('sched1', '2026-12-20')).toBe('pm-sched1-2026-12-20')
    expect(computeNextDueDate('2026-01-01', 30)).toBe('2026-01-31')

    const recs = generateMaintenanceRecommendations(
      [
        {
          id: 'a1',
          assetId: 'DRN-001',
          name: 'Sector 5 Drain',
          category: 'Drainage',
          condition: 'Critical',
          status: 'Active',
          lastMaintenanceDate: '2026-01-01',
          linkedComplaintIds: ['c1', 'c2', 'c3'],
          repairHistory: [{}, {}],
        },
        {
          id: 'a2',
          assetId: 'STR-002',
          name: 'Archived Lamp',
          category: 'Streetlight',
          condition: 'Critical',
          status: 'Archived',
        },
      ],
      {},
      new Date('2026-12-20')
    )
    expect(recs).toHaveLength(1)
    expect(recs[0].assetId).toBe('a1')
    expect(recs[0].priority).toBe('Critical')
  })
})
