import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockNavigate = vi.fn()
const mockOnSnapshot = vi.fn()
const mockUnsubscribe = vi.fn()
const mockBatchUpdate = vi.fn()
const mockBatchCommit = vi.fn()
const mockWriteBatch = vi.fn(() => ({
  update: mockBatchUpdate,
  commit: mockBatchCommit,
}))
const mockDoc = vi.fn((_db, col, id) => `${col}/${id}`)
const mockGetDocs = vi.fn()

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}))

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => key,
  }),
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'notifications-col'),
  query: vi.fn(() => 'notifications-query'),
  where: vi.fn(() => 'where-clause'),
  limit: vi.fn(() => 'limit-clause'),
  onSnapshot: (...args) => mockOnSnapshot(...args),
  doc: (...args) => mockDoc(...args),
  writeBatch: (...args) => mockWriteBatch(...args),
  getDocs: (...args) => mockGetDocs(...args),
}))

vi.mock('@/firebase/services', () => ({
  db: {},
}))

vi.mock('@/utils/relativeTime', () => ({
  formatRelativeTime: () => '5m ago',
}))

vi.mock('@/components/common/PageHeader', () => ({
  PageHeader: ({ title, description }) => (
    <header>
      <h1>{title}</h1>
      <p>{description}</p>
    </header>
  ),
}))

import { AdminNotificationsPage } from './AdminNotificationsPage'

describe('AdminNotificationsPage', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
    mockUnsubscribe.mockReset()
    mockBatchUpdate.mockReset()
    mockBatchCommit.mockReset().mockResolvedValue(undefined)
    mockWriteBatch.mockClear()
    mockDoc.mockClear()
    mockGetDocs.mockReset().mockResolvedValue({ empty: true, docs: [] })
    mockOnSnapshot.mockReset().mockImplementation(() => mockUnsubscribe)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('renders loading state initially and empty state when no admin notifications exist', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<AdminNotificationsPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'notifications' })).toBeTruthy()
    expect(screen.getByRole('status', { name: 'loadingNotifications' })).toBeTruthy()

    await act(async () => {
      snapshotCallback({ docs: [] })
    })

    expect(screen.queryByRole('status', { name: 'loadingNotifications' })).toBeNull()
    expect(screen.getByText('noNotificationsYet')).toBeTruthy()
    expect(screen.getByText('adminNotificationsEmptyDescription')).toBeTruthy()
    expect(mockWriteBatch).not.toHaveBeenCalled()
  })

  it('renders admin notifications with titles, messages, timestamps, and acknowledges only unread ones', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<AdminNotificationsPage />)

    await act(async () => {
      snapshotCallback({
        docs: [
          {
            id: 'admin-notif-1',
            data: () => ({
              title: 'New Critical Report',
              message: 'Water main burst reported on Oak Ave.',
              read: false,
              createdAt: { toDate: () => new Date('2026-01-10T10:00:00Z') },
            }),
          },
          {
            id: 'admin-notif-2',
            data: () => ({
              title: 'Report Escalated',
              message: 'Issue #42 escalated to Public Works.',
              read: true,
              createdAt: { toDate: () => new Date('2026-01-09T10:00:00Z') },
            }),
          },
        ],
      })
    })

    expect(screen.queryByText('noNotificationsYet')).toBeNull()
    expect(screen.getByText('New Critical Report')).toBeTruthy()
    expect(screen.getByText('Water main burst reported on Oak Ave.')).toBeTruthy()
    expect(screen.getByText('Report Escalated')).toBeTruthy()
    expect(screen.getByText('Issue #42 escalated to Public Works.')).toBeTruthy()
    expect(screen.getAllByText('5m ago')).toHaveLength(2)

    expect(mockWriteBatch).toHaveBeenCalledTimes(1)
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1)
    expect(mockBatchUpdate).toHaveBeenCalledWith('notifications/admin-notif-1', {
      read: true,
    })
    expect(mockBatchCommit).toHaveBeenCalledTimes(1)
  })

  it('does not commit an acknowledgment batch when all notifications are already read', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<AdminNotificationsPage />)

    await act(async () => {
      snapshotCallback({
        docs: [
          {
            id: 'admin-notif-read',
            data: () => ({
              title: 'Already Acknowledged',
              message: 'No action needed.',
              read: true,
              createdAt: { toDate: () => new Date('2026-01-08T10:00:00Z') },
            }),
          },
        ],
      })
    })

    expect(screen.getByText('Already Acknowledged')).toBeTruthy()
    expect(mockWriteBatch).not.toHaveBeenCalled()
    expect(mockBatchCommit).not.toHaveBeenCalled()
  })

  it('navigates to the linked report when clicking a notification with issueId and cleans up listener on unmount', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })
    mockGetDocs.mockResolvedValue({
      empty: false,
      docs: [{ id: 'doc-99' }],
    })

    const { unmount } = render(<AdminNotificationsPage />)

    await act(async () => {
      snapshotCallback({
        docs: [
          {
            id: 'admin-notif-nav',
            data: () => ({
              title: 'Inspect Report',
              message: 'Click to open report.',
              issueId: 'CC-99',
              read: true,
              createdAt: { toDate: () => new Date('2026-01-10T10:00:00Z') },
            }),
          },
        ],
      })
    })

    await act(async () => {
      fireEvent.click(screen.getByText('Inspect Report'))
    })

    expect(mockNavigate).toHaveBeenCalledWith('/admin/reports/doc-99')

    unmount()
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1)
  })
})
