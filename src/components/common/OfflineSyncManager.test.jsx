import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockUser, mockAuth } = vi.hoisted(() => {
  const user = { uid: 'user-123' }
  return {
    mockUser: user,
    mockAuth: { currentUser: user },
  }
})

const mockGetPendingComplaints = vi.fn()
const mockMarkComplaintSyncing = vi.fn()
const mockMarkComplaintPending = vi.fn()
const mockRemoveOfflineComplaint = vi.fn()
const mockSyncOfflineComplaint = vi.fn()

vi.mock('@/firebase/services', () => ({
  auth: mockAuth,
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser }),
}))

vi.mock('@/utils/syncLock', () => ({
  withOfflineSyncLock: (fn) => fn(),
}))

vi.mock('@/utils/offlineQueue', () => ({
  getPendingComplaints: (...args) => mockGetPendingComplaints(...args),
  markComplaintSyncing: (...args) => mockMarkComplaintSyncing(...args),
  markComplaintPending: (...args) => mockMarkComplaintPending(...args),
  removeOfflineComplaint: (...args) => mockRemoveOfflineComplaint(...args),
}))

vi.mock('@/firebase/offlineComplaintSync', () => ({
  syncOfflineComplaint: (...args) => mockSyncOfflineComplaint(...args),
}))

import OfflineSyncManager from './OfflineSyncManager'

function setNavigatorOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value,
  })
}

describe('OfflineSyncManager', () => {
  beforeEach(() => {
    mockAuth.currentUser = mockUser
    setNavigatorOnline(true)
    mockGetPendingComplaints.mockReset().mockResolvedValue([])
    mockMarkComplaintSyncing.mockReset().mockResolvedValue(undefined)
    mockMarkComplaintPending.mockReset().mockResolvedValue(undefined)
    mockRemoveOfflineComplaint.mockReset().mockResolvedValue(undefined)
    mockSyncOfflineComplaint.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders null and registers/cleans up the online event listener', () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')

    const { container, unmount } = render(<OfflineSyncManager />)

    expect(container.firstChild).toBeNull()
    expect(addSpy).toHaveBeenCalledWith('online', expect.any(Function))

    unmount()
    expect(removeSpy).toHaveBeenCalledWith('online', expect.any(Function))
  })

  it('does not synchronize while offline and triggers sync when online event fires', async () => {
    setNavigatorOnline(false)
    mockGetPendingComplaints.mockResolvedValue([{ localId: 'c-1', title: 'Pothole' }])

    render(<OfflineSyncManager />)

    expect(mockGetPendingComplaints).not.toHaveBeenCalled()
    expect(mockSyncOfflineComplaint).not.toHaveBeenCalled()

    setNavigatorOnline(true)
    window.dispatchEvent(new Event('online'))

    await waitFor(() => {
      expect(mockGetPendingComplaints).toHaveBeenCalledWith('user-123')
      expect(mockMarkComplaintSyncing).toHaveBeenCalledWith('c-1')
      expect(mockSyncOfflineComplaint).toHaveBeenCalledWith(
        { localId: 'c-1', title: 'Pothole' },
        mockUser
      )
      expect(mockRemoveOfflineComplaint).toHaveBeenCalledWith('c-1')
    })
  })

  it('does not call syncOfflineComplaint when the offline queue is empty', async () => {
    mockGetPendingComplaints.mockResolvedValue([])

    render(<OfflineSyncManager />)

    await waitFor(() => {
      expect(mockGetPendingComplaints).toHaveBeenCalledWith('user-123')
    })
    expect(mockSyncOfflineComplaint).not.toHaveBeenCalled()
    expect(mockMarkComplaintSyncing).not.toHaveBeenCalled()
    expect(mockRemoveOfflineComplaint).not.toHaveBeenCalled()
  })

  it('marks complaint as pending and logs error when synchronization fails', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGetPendingComplaints.mockResolvedValue([{ localId: 'c-err', title: 'Leak' }])
    mockSyncOfflineComplaint.mockRejectedValue(new Error('Network timeout'))

    render(<OfflineSyncManager />)

    await waitFor(() => {
      expect(mockMarkComplaintSyncing).toHaveBeenCalledWith('c-err')
      expect(mockMarkComplaintPending).toHaveBeenCalledWith('c-err')
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Failed to synchronize complaint:',
        'c-err',
        expect.any(Error)
      )
    })

    expect(mockRemoveOfflineComplaint).not.toHaveBeenCalled()
  })
})
