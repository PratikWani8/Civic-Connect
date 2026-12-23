// @vitest-environment jsdom

import { StrictMode, act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOfflineSync } from './useOfflineSync'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const runtime = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'citizen-1' } },
  user: { uid: 'citizen-1' },
  online: true,
  submissions: new Map(),
  syncImpl: null,
  syncCalls: [],
  registerBackgroundSync: vi.fn(async () => true),
}))

vi.mock('@/firebase/services', () => ({
  auth: runtime.auth,
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: runtime.user }),
}))

vi.mock('@/firebase/offlineComplaintSync', () => ({
  syncOfflineComplaint: (complaint, session) => {
    runtime.syncCalls.push(complaint.localId)
    return runtime.syncImpl(complaint, session)
  },
}))

vi.mock('@/utils/syncLock', () => ({
  withOfflineSyncLock: async (fn) => fn(),
}))

vi.mock('@/utils/offlineMigration', () => ({ migrateOfflineSubmissions: async () => [] }))
vi.mock('@/utils/offlineQueue', () => ({
  getOfflineComplaintCount: vi.fn(async () => runtime.legacyCount),
  getPendingComplaints: vi.fn(async () => []),
  markComplaintSyncing: vi.fn(),
  markComplaintPending: vi.fn(),
  removeOfflineComplaint: vi.fn(),
}))

vi.mock('@/utils/offlineSyncQueue', () => {
  const SYNC_STATES = Object.freeze({
    QUEUED: 'queued',
    SYNCING: 'syncing',
    CONFLICT: 'conflict', FAILED: 'failed',
  })

  return {
    QUEUE_CHANGE_EVENT: 'civic-offline-queue-changed',
    SYNC_STATES,
    subscribeOfflineQueueChanges: () => () => {},
    calculateBackoffMs: (retryCount = 0, baseMs = 2000, maxMs = 300000) =>
      Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, Number(retryCount) || 0))),
    getQueuedSubmissions: async (uid) =>
      [...runtime.submissions.values()].filter((item) => !uid || item.userId === uid),
    getPendingSubmissionsForSync: async (uid, nowMs = Date.now()) =>
      [...runtime.submissions.values()].filter((item) => {
        if (uid && item.userId !== uid) return false
        if (item.syncState === SYNC_STATES.QUEUED) return true
        if (item.syncState === SYNC_STATES.FAILED) {
          return !item.nextRetryAt || nowMs >= item.nextRetryAt
        }
        return false
      }),
    updateSubmissionState: async (localId, syncState, meta = {}) => {
      const current = runtime.submissions.get(localId)
      if (!current) return false
      runtime.submissions.set(localId, {
        ...current,
        syncState,
        ...(meta.retryCount !== undefined ? { retryCount: meta.retryCount } : {}),
        ...(meta.nextRetryAt !== undefined ? { nextRetryAt: meta.nextRetryAt } : {}),
        ...(meta.lastError !== undefined ? { lastError: meta.lastError } : {}),
      })
      return true
    },
    removeSyncedSubmission: async (localId) => {
      runtime.submissions.delete(localId)
      return true
    },
    registerBackgroundSync: (...args) => runtime.registerBackgroundSync(...args),
  }
})

function HookHarness({ onApi }) {
  const api = useOfflineSync()
  onApi(api)
  return null
}

async function flushEffects() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('useOfflineSync lifecycle and retryTimerRef regression', () => {
  let container
  let root
  let latestApi

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-12T10:00:00.000Z'))

    runtime.auth.currentUser = { uid: 'citizen-1' }
    runtime.user = { uid: 'citizen-1' }
    runtime.online = true
    runtime.submissions = new Map()
    runtime.syncCalls = []
    runtime.syncImpl = async () => {}
    runtime.registerBackgroundSync.mockClear()

    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => runtime.online)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    latestApi = null
  })

  afterEach(() => {
    if (root) {
      act(() => {
        root.unmount()
      })
    }
    container?.remove()
    container = null
    root = null
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('mounts cleanly inside StrictMode without ReferenceError: retryTimerRef is not defined', async () => {
    await act(async () => {
      root.render(
        <StrictMode>
          <HookHarness onApi={api => { latestApi = api }} />
        </StrictMode>
      )
    })
    await flushEffects()

    expect(console.error).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('preserves version conflicts across manual and automatic retries', async () => {
    runtime.submissions.set('edit', { userId: 'citizen-1', localId: 'edit', syncState: 'queued' })
    runtime.syncImpl = async () => { throw Object.assign(new Error('Changed'), { code: 'VERSION_CONFLICT' }) }
    await act(async () => {
      root.render(<HookHarness onApi={api => { latestApi = api }} />)
    })
    await act(async () => { await latestApi.syncComplaints({ forceAll: true }) })
    expect(runtime.syncCalls).toEqual(['edit'])
    expect(runtime.submissions.get('edit')).toMatchObject({ syncState: 'conflict', lastError: 'Changed' })
    expect(latestApi.pendingCount).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears the pending retry timer when the component unmounts', async () => {
    runtime.submissions.set('local-1', {
      localId: 'local-1',
      userId: 'citizen-1',
      syncState: 'queued',
      retryCount: 0,
      nextRetryAt: 0,
    })
    runtime.syncImpl = async () => {
      throw new Error('temporary network outage')
    }

    await act(async () => {
      root.render(<HookHarness onApi={(api) => { latestApi = api }} />)
    })
    await flushEffects()

    expect(runtime.syncCalls).toEqual(['local-1'])
    expect(vi.getTimerCount()).toBe(1)

    await act(async () => {
      root.unmount()
    })
    root = null

    expect(vi.getTimerCount()).toBe(0)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })

    expect(runtime.syncCalls).toEqual(['local-1'])
  })

  it('replaces an existing retry timer rather than scheduling duplicate timers', async () => {
    runtime.submissions.set('local-1', {
      localId: 'local-1',
      userId: 'citizen-1',
      syncState: 'queued',
      retryCount: 0,
      nextRetryAt: 0,
    })
    runtime.syncImpl = async () => {
      throw new Error('server unavailable')
    }

    await act(async () => {
      root.render(<HookHarness onApi={(api) => { latestApi = api }} />)
    })
    await flushEffects()

    // Retry #1 scheduled for ~2000ms
    expect(runtime.syncCalls).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(1)

    // Advance 500ms and force a second retry manually; old 2000ms timer must be replaced by 4000ms timer
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
      await latestApi.syncComplaints({ forceAll: true })
    })
    await flushEffects()

    expect(runtime.syncCalls).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(1)

    // Advancing 1600ms (past original 2000ms mark) should NOT fire because the first timer was cleared
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1600)
    })
    expect(runtime.syncCalls).toHaveLength(2)

    // Advancing the remainder to reach the 4000ms replacement retry fires exactly once
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2400)
    })
    await flushEffects()
    expect(runtime.syncCalls).toHaveLength(3)
  })

  it('clears the retry timer when a retry succeeds', async () => {
    runtime.submissions.set('local-1', {
      localId: 'local-1',
      userId: 'citizen-1',
      syncState: 'queued',
      retryCount: 0,
      nextRetryAt: 0,
    })

    let attempt = 0
    runtime.syncImpl = async () => {
      attempt += 1
      if (attempt === 1) {
        throw new Error('transient error')
      }
    }

    await act(async () => {
      root.render(<HookHarness onApi={(api) => { latestApi = api }} />)
    })
    await flushEffects()

    expect(runtime.syncCalls).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(1)

    // Manual retry succeeds cleanly and drains queue; timer must stay cleared
    await act(async () => {
      await latestApi.syncComplaints({ forceAll: true })
    })
    await flushEffects()

    expect(runtime.syncCalls).toHaveLength(2)
    expect(runtime.submissions.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    expect(runtime.syncCalls).toHaveLength(2)
  })

  it('cancels pending retry timers when going offline and flushes pending complaints when back online', async () => {
    runtime.submissions.set('local-1', {
      localId: 'local-1',
      userId: 'citizen-1',
      syncState: 'queued',
      retryCount: 0,
      nextRetryAt: 0,
    })

    let shouldFail = true
    runtime.syncImpl = async () => {
      if (shouldFail) {
        throw new Error('flaky network')
      }
    }

    await act(async () => {
      root.render(<HookHarness onApi={(api) => { latestApi = api }} />)
    })
    await flushEffects()

    expect(runtime.syncCalls).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(1)
    expect(latestApi.isOnline).toBe(true)

    // Going offline cancels the pending retry timer immediately
    await act(async () => {
      runtime.online = false
      window.dispatchEvent(new Event('offline'))
    })
    await flushEffects()

    expect(latestApi.isOnline).toBe(false)
    expect(vi.getTimerCount()).toBe(0)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    expect(runtime.syncCalls).toHaveLength(1)

    // Restoring network connection beyond nextRetryAt synchronizes pending item cleanly
    shouldFail = false
    await act(async () => {
      runtime.online = true
      window.dispatchEvent(new Event('online'))
    })
    await flushEffects()

    expect(latestApi.isOnline).toBe(true)
    expect(runtime.syncCalls).toHaveLength(2)
    expect(runtime.submissions.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels the pending retry timer when the user signs out', async () => {
    runtime.submissions.set('local-1', {
      localId: 'local-1',
      userId: 'citizen-1',
      syncState: 'queued',
      retryCount: 0,
      nextRetryAt: 0,
    })
    runtime.syncImpl = async () => {
      throw new Error('first failure')
    }

    await act(async () => {
      root.render(<HookHarness onApi={(api) => { latestApi = api }} />)
    })
    await flushEffects()
    expect(vi.getTimerCount()).toBe(1)

    // Signing out triggers cleanup via user.uid change and clears pending timer
    runtime.auth.currentUser = null
    runtime.user = null
    await act(async () => {
      root.render(<HookHarness onApi={(api) => { latestApi = api }} />)
    })
    await flushEffects()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not schedule a retry timer when unmounted mid-flight during async sync', async () => {
    runtime.submissions.set('local-2', {
      localId: 'local-2',
      userId: 'citizen-1',
      syncState: 'queued',
      retryCount: 0,
      nextRetryAt: 0,
    })

    let rejectInFlight
    runtime.syncImpl = () =>
      new Promise((_, reject) => {
        rejectInFlight = reject
      })

    await act(async () => {
      root.render(<HookHarness onApi={(api) => { latestApi = api }} />)
    })
    await flushEffects()
    expect(typeof rejectInFlight).toBe('function')

    await act(async () => {
      root.unmount()
    })
    root = null

    await act(async () => {
      rejectInFlight(new Error('late rejection after unmount'))
      await Promise.resolve()
    })
    await flushEffects()

    expect(vi.getTimerCount()).toBe(0)
  })
})
