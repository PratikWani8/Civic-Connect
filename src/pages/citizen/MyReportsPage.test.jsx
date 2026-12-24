import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockNavigate = vi.fn()
const mockOnSnapshot = vi.fn()
const mockUnsubscribe = vi.fn()
const mockGetReportQueryCache = vi.fn()
const mockSetReportQueryCache = vi.fn()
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
    language: 'en',
  }),
}))

vi.mock('@/utils/reportQueryCache', () => ({
  getReportQueryCache: (...args) => mockGetReportQueryCache(...args),
  setReportQueryCache: (...args) => mockSetReportQueryCache(...args),
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'issues-col'),
  query: vi.fn(() => 'issues-query'),
  where: vi.fn(() => 'where-clause'),
  onSnapshot: (...args) => mockOnSnapshot(...args),
  doc: vi.fn(),
  deleteDoc: vi.fn(),
}))

vi.mock('@/firebase/services', () => ({
  db: {},
}))

vi.mock('@/firebase/snapshot', () => ({
  isUnconfirmedEmpty: () => false,
}))

vi.mock('@/firebase/complaintId', () => ({
  getDisplayId: (report) => report.displayId || report.id,
}))

vi.mock('@/hooks/useComplaintEditSave', () => ({
  useComplaintEditSave: () => ({
    savingEdit: false,
    saveEdit: vi.fn(),
  }),
}))

vi.mock('framer-motion', () => ({
  motion: {
    div: ({
      children,
      initial: _initial,
      animate: _animate,
      transition: _transition,
      ...props
    }) => <div {...props}>{children}</div>,
  },
}))

vi.mock('@/components/common/ComplaintCardSkeleton', () => ({
  ComplaintCardSkeleton: () => <div data-testid="complaint-skeleton" />,
}))

vi.mock('@/components/common/EmptyState', () => ({
  EmptyState: ({ heading, description, actionLabel, onAction }) => (
    <div data-testid="empty-state">
      <h2>{heading}</h2>
      <p>{description}</p>
      <button type="button" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  ),
}))

vi.mock('@/components/common/ConnectionErrorBanner', () => ({
  ConnectionErrorBanner: ({ onRetry }) => (
    <div data-testid="connection-error">
      <button type="button" onClick={onRetry}>
        Retry
      </button>
    </div>
  ),
}))

vi.mock('@/components/common/DepartmentCrest', () => ({
  DepartmentCrest: ({ department }) => <span>{department}</span>,
  CategoryAvatar: ({ category }) => <span>{category}</span>,
}))

import { MyReportsPage } from './MyReportsPage'

describe('MyReportsPage', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
    mockUnsubscribe.mockReset()
    mockGetReportQueryCache.mockReset().mockResolvedValue(null)
    mockSetReportQueryCache.mockReset().mockResolvedValue(undefined)
    mockOnSnapshot.mockReset().mockImplementation(() => mockUnsubscribe)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('renders loading skeletons while reports are being fetched', () => {
    render(<MyReportsPage />)

    const skeletons = screen.getAllByTestId('complaint-skeleton')
    expect(skeletons).toHaveLength(6)
    expect(screen.queryByTestId('empty-state')).toBeNull()
  })

  it('renders empty state when citizen has no submitted reports and navigates to /report on action', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, _opts, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<MyReportsPage />)

    await act(async () => {
      snapshotCallback({
        metadata: { fromCache: false },
        docs: [],
      })
    })

    expect(screen.queryAllByTestId('complaint-skeleton')).toHaveLength(0)
    expect(screen.getByTestId('empty-state')).toBeTruthy()
    expect(screen.getByText('noReportsYet')).toBeTruthy()
    expect(screen.getByText('noReportsDescription')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'reportAnIssue' }))
    expect(mockNavigate).toHaveBeenCalledWith('/report')
  })

  it('renders submitted reports with titles, categories, and status badges', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, _opts, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<MyReportsPage />)

    await act(async () => {
      snapshotCallback({
        metadata: { fromCache: false },
        docs: [
          {
            id: 'rep-1',
            data: () => ({
              displayId: 'CC-101',
              title: 'Broken Streetlight',
              category: 'Lighting',
              department: 'Electrical',
              status: 'Pending',
              createdAt: { toDate: () => new Date('2026-01-10T10:00:00Z') },
            }),
          },
          {
            id: 'rep-2',
            data: () => ({
              displayId: 'CC-102',
              title: 'Pothole on Main St',
              category: 'Roads',
              department: 'Public Works',
              status: 'Resolved',
              createdAt: { toDate: () => new Date('2026-01-12T10:00:00Z') },
            }),
          },
        ],
      })
    })

    expect(screen.queryAllByTestId('complaint-skeleton')).toHaveLength(0)
    expect(screen.queryByTestId('empty-state')).toBeNull()

    expect(screen.getByText('Broken Streetlight')).toBeTruthy()
    expect(screen.getByText('Pothole on Main St')).toBeTruthy()
    expect(screen.getByText('Lighting')).toBeTruthy()
    expect(screen.getByText('Roads')).toBeTruthy()
    expect(screen.getByText('statusPending')).toBeTruthy()
    expect(screen.getByText('statusResolved')).toBeTruthy()
  })

  it('shows a filtered empty state and restores reports when search is cleared', async () => {
    let snapshotCallback
    mockOnSnapshot.mockImplementation((_q, _opts, onNext) => {
      snapshotCallback = onNext
      return mockUnsubscribe
    })

    render(<MyReportsPage />)

    await act(async () => {
      snapshotCallback({
        metadata: { fromCache: false },
        docs: [{
          id: 'rep-1',
          data: () => ({
            title: 'Broken Streetlight',
            category: 'Lighting',
            status: 'Pending',
            createdAt: { toDate: () => new Date('2026-01-10T10:00:00Z') },
          }),
        }],
      })
    })

    fireEvent.change(screen.getByPlaceholderText('searchMyReports'), {
      target: { value: 'does-not-exist' },
    })

    expect(screen.getByText('noComplaintsFound')).toBeTruthy()
    expect(screen.getByText('noComplaintsFoundDescription')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'clearSearch' }))

    expect(screen.getByText('Broken Streetlight')).toBeTruthy()
    expect(screen.queryByText('noComplaintsFound')).toBeNull()
  })

  it('renders connection error banner when report fetching fails', async () => {
    let errorCallback
    mockOnSnapshot.mockImplementation((_q, _opts, _onNext, onError) => {
      errorCallback = onError
      return mockUnsubscribe
    })

    render(<MyReportsPage />)

    await act(async () => {
      errorCallback(new Error('Firestore unavailable'))
    })

    expect(screen.getByTestId('connection-error')).toBeTruthy()
    expect(screen.queryAllByTestId('complaint-skeleton')).toHaveLength(0)
  })
})
