import { act, cleanup, render, screen } from '@testing-library/react'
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
const mockUser = { uid: 'citizen-1', name: 'Asha' }

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser }),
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
  onSnapshot: (...args) => mockOnSnapshot(...args),
  doc: (...args) => mockDoc(...args),
  writeBatch: (...args) => mockWriteBatch(...args),
}))

vi.mock('@/firebase/services', () => ({
  db: {},
}))

vi.mock('@/firebase/notifications', () => ({
  getPushPermissionStatus: vi.fn(() => 'granted'),
  requestPushPermission: vi.fn(),
}))

vi.mock('@/firebase/complaintReferences', () => ({
  resolveCitizenComplaintDocumentId: vi.fn(),
}))

vi.mock('@/utils/relativeTime', () => ({
  formatRelativeTime: () => 'just now',
}))

vi.mock('@/components/common/PageHeader', () => ({
  PageHeader: ({ title, description }) => (
    <header>
      <h1>{title}</h1>
      <p>{description}</p>
    </header>
  ),
}))

vi.mock('@/components/common/EmptyState', () => ({
  EmptyState: ({ heading, description }) => (
    <div data-testid="empty-state">
      <h2>{heading}</h2>
      <p>{description}</p>
    </div>
  ),
}))

import { NotificationsPage } from './NotificationsPage'

describe('NotificationsPage', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
    mockUnsubscribe.mockReset()
    mockBatchUpdate.mockReset()
    mockBatchCommit.mockReset().mockResolvedValue(undefined)
    mockWriteBatch.mockClear()
    mockDoc.mockClear()
    mockOnSnapshot.mockReset().mockImplementation(() => mockUnsubscribe)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('renders page header and empty state when no notifications exist', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<NotificationsPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'notifications' })).toBeTruthy()
    expect(screen.getByText('notificationsDescription')).toBeTruthy()

    await act(async () => {
      snapshotCallback({ docs: [] })
    })

    expect(screen.getByTestId('empty-state')).toBeTruthy()
    expect(screen.getByText('notificationAllCaughtUp')).toBeTruthy()
    expect(screen.getByText('notificationEmptyDescription')).toBeTruthy()
    expect(mockWriteBatch).not.toHaveBeenCalled()
  })

  it('renders read and unread notifications and marks only unread ones as read', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<NotificationsPage />)

    await act(async () => {
      snapshotCallback({
        docs: [
          {
            id: 'notif-unread',
            data: () => ({
              type: 'status_update',
              title: 'Issue Resolved',
              message: 'Your pothole report was resolved.',
              read: false,
              createdAt: { toDate: () => new Date('2026-01-10T10:00:00Z') },
            }),
          },
          {
            id: 'notif-read',
            data: () => ({
              type: 'department_assigned',
              title: 'Department Assigned',
              message: 'Assigned to Public Works.',
              read: true,
              createdAt: { toDate: () => new Date('2026-01-09T10:00:00Z') },
            }),
          },
        ],
      })
    })

    expect(screen.queryByTestId('empty-state')).toBeNull()
    expect(screen.getByText('Issue Resolved')).toBeTruthy()
    expect(screen.getByText('Your pothole report was resolved.')).toBeTruthy()
    expect(screen.getByText('Department Assigned')).toBeTruthy()
    expect(screen.getByText('Assigned to Public Works.')).toBeTruthy()

    expect(mockWriteBatch).toHaveBeenCalledTimes(1)
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1)
    expect(mockBatchUpdate).toHaveBeenCalledWith('notifications/notif-unread', {
      read: true,
    })
    expect(mockBatchCommit).toHaveBeenCalledTimes(1)
  })

  it('does not commit a read batch when all notifications are already read', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<NotificationsPage />)

    await act(async () => {
      snapshotCallback({
        docs: [
          {
            id: 'notif-read-only',
            data: () => ({
              type: 'new_complaint',
              title: 'Report Received',
              message: 'We received your report.',
              read: true,
              createdAt: { toDate: () => new Date('2026-01-08T10:00:00Z') },
            }),
          },
        ],
      })
    })

    expect(screen.getByText('Report Received')).toBeTruthy()
    expect(mockWriteBatch).not.toHaveBeenCalled()
    expect(mockBatchCommit).not.toHaveBeenCalled()
  })

  it('cleans up the Firestore listener on unmount', () => {
    const { unmount } = render(<NotificationsPage />)

    expect(mockOnSnapshot).toHaveBeenCalledTimes(1)
    unmount()
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1)
  })
})
