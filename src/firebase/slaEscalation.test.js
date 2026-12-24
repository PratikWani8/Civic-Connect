import { beforeEach, expect, it, vi } from 'vitest'
import {
  buildEscalationKey,
  computeEscalationTier,
  escalateSingleComplaint,
  evaluateAndEscalateComplaints,
} from './slaEscalation'
import { createTransactionStore } from './testSupport/transactionStore'

const HOUR_MS = 60 * 60 * 1000
const BASE_TIME = Date.UTC(2026, 11, 1, 10, 0, 0)

const backend = vi.hoisted(() => ({ store: null }))

vi.mock('./services', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (...parts) => parts.length === 1 ? parts[0] : parts.slice(1).join('/'),
  collection: (_db, name) => name,
  query: (...args) => args,
  where: (...args) => args,
  serverTimestamp: () => 'SERVER_TIMESTAMP',
  runTransaction: (...args) => backend.store.runTransaction(...args),
  getDocs: async () => ({
    docs: backend.store.activeIds.map((id) => ({ id })),
  }),
}))

beforeEach(() => {
  const store = createTransactionStore({
    'issues/iss-1': {
      complaintId: 'CMP-2026-0001',
      title: 'Burst water main',
      status: 'Pending',
      severity: 'Critical',
      createdAt: BASE_TIME,
    },
  })
  store.activeIds = ['iss-1']
  backend.store = store
})

it('respects exact boundary timestamps (deadline - 1ms vs deadline)', () => {
  const complaint = { status: 'Pending', severity: 'Critical', createdAt: BASE_TIME }

  expect(computeEscalationTier(complaint, BASE_TIME + 2 * HOUR_MS - 1)).toBe('L0')
  expect(computeEscalationTier(complaint, BASE_TIME + 2 * HOUR_MS)).toBe('L1')
  expect(computeEscalationTier(complaint, BASE_TIME + 6 * HOUR_MS - 1)).toBe('L1')
  expect(computeEscalationTier(complaint, BASE_TIME + 6 * HOUR_MS)).toBe('L2')
  expect(computeEscalationTier(complaint, BASE_TIME + 12 * HOUR_MS - 1)).toBe('L2')
  expect(computeEscalationTier(complaint, BASE_TIME + 12 * HOUR_MS)).toBe('L3')
})

it('dynamically recalculates tier on severity overrides', async () => {
  backend.store.write('issues/iss-2', {
    complaintId: 'CMP-2026-0002',
    title: 'Streetlight flicker',
    status: 'Pending',
    severity: 'Low',
    createdAt: BASE_TIME,
  })

  // At +3 hours, Low severity (48h L1) is still L0
  const atThreeHours = BASE_TIME + 3 * HOUR_MS
  const initialRun = await escalateSingleComplaint('iss-2', atThreeHours)
  expect(initialRun.escalated).toBe(false)

  // Override severity to Critical (2h L1) -> immediately eligible for L1
  backend.store.write('issues/iss-2', {
    ...backend.store.read('issues/iss-2'),
    severity: 'Critical',
  })

  const overrideRun = await escalateSingleComplaint('iss-2', atThreeHours)
  expect(overrideRun.escalated).toBe(true)
  expect(overrideRun.toTier).toBe('L1')
})

it('is strictly idempotent across repeated and concurrent runs', async () => {
  const atTwoHours = BASE_TIME + 2 * HOUR_MS

  // Concurrent batch + repeated runs at the same timestamp
  await Promise.all([
    evaluateAndEscalateComplaints(atTwoHours),
    evaluateAndEscalateComplaints(atTwoHours),
    escalateSingleComplaint('iss-1', atTwoHours),
  ])

  const key = buildEscalationKey('iss-1', 'L1', 0)
  const issue = backend.store.read('issues/iss-1')
  expect(issue.escalationTier).toBe('L1')
  expect(issue.escalationKeys).toEqual([key])

  const eventWrites = backend.store.history.filter((w) => w.key === `complaintEvents/${key}`)
  const notifWrites = backend.store.history.filter((w) => w.key === `notifications/${key}`)
  expect(eventWrites).toHaveLength(1)
  expect(notifWrites).toHaveLength(1)
})

it('never escalates resolved or closed complaints', async () => {
  backend.store.write('issues/iss-1', {
    ...backend.store.read('issues/iss-1'),
    status: 'Resolved',
  })

  const res = await escalateSingleComplaint('iss-1', BASE_TIME + 24 * HOUR_MS)
  expect(res.escalated).toBe(false)
  expect(res.reason).toBe('terminal_status')
})