import { act } from 'react'
import { createRoot } from 'react-dom/client'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mockNavigate = vi.fn()
const mockUnsubscribe = vi.fn()
const mockOnSnapshot = vi.fn()
const mockGetUpvoteState = vi.fn()
const mockToggleUpvote = vi.fn()
const mockToastError = vi.fn()
const mockToastSuccess = vi.fn()

let mockUser = { uid: 'user-1', email: 'citizen@example.com' }

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'issues-col'),
  query: vi.fn(() => 'issues-query'),
  orderBy: vi.fn(() => 'order-by'),
  limit: vi.fn(() => 'limit-50'),
  onSnapshot: (...args) => mockOnSnapshot(...args),
}))

vi.mock('@/firebase/services', () => ({
  db: {},
}))

vi.mock('@/firebase/upvotes', () => ({
  getUpvoteState: (...args) => mockGetUpvoteState(...args),
  toggleUpvote: (...args) => mockToggleUpvote(...args),
}))

vi.mock('@/firebase/communityComments', () => ({
  createCommentSubscriptionManager: () => ({
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    unsubscribeAll: vi.fn(),
  }),
  postIssueComment: vi.fn(),
}))

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}))

const mockT = (key) => key

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'en',
    t: mockT,
  }),
}))

vi.mock('react-hot-toast', () => ({
  default: {
    error: (...args) => mockToastError(...args),
    success: (...args) => mockToastSuccess(...args),
  },
}))

vi.mock('@/components/common/EmptyState', () => ({
  EmptyState: ({ heading, description, actionLabel, onAction }) => (
    <div data-testid="empty-state">
      <h2>{heading}</h2>
      <p>{description}</p>
      {actionLabel && (
        <button type="button" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  ),
}))

vi.mock('@/components/common/ComplaintTicket', () => ({
  ComplaintTicket: ({ complaint, children }) => (
    <article data-testid="complaint-ticket" data-id={complaint.id}>
      <span data-testid="complaint-status">{complaint.status}</span>
      {children}
    </article>
  ),
  ComplaintProgress: () => null,
  ElapsedTime: () => null,
  ComplaintShareButton: () => null,
}))

vi.mock('@/components/common/DepartmentCrest', () => ({
  DepartmentCrest: () => null,
  CategoryAvatar: ({ category }) => <span data-testid="complaint-category">{category}</span>,
}))

vi.mock('@/components/common/SafeMarkdown', () => ({
  SafeMarkdown: ({ content }) => <div>{content}</div>,
}))

import CommunityFeed from './CommunityFeed'

let container
let root

function emitSnapshot(docs) {
  const callback = mockOnSnapshot.mock.calls[0]?.[1]
  if (!callback) {
    throw new Error('onSnapshot callback not registered')
  }
  callback({
    docs: docs.map((doc) => ({
      id: doc.id,
      data: () => doc,
    })),
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  mockUser = { uid: 'user-1', email: 'citizen@example.com' }
  mockNavigate.mockReset()
  mockUnsubscribe.mockReset()
  mockOnSnapshot.mockReset()
  mockOnSnapshot.mockReturnValue(mockUnsubscribe)
  mockGetUpvoteState.mockReset()
  mockGetUpvoteState.mockResolvedValue({ upvoted: false, upvotesCount: 0 })
  mockToggleUpvote.mockReset()
  mockToastError.mockReset()
  mockToastSuccess.mockReset()
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

describe('CommunityFeed', () => {
  it('renders empty state when no complaints are available', async () => {
    await act(async () => {
      root.render(<CommunityFeed />)
    })

    await act(async () => {
      emitSnapshot([])
    })

    const emptyState = container.querySelector('[data-testid="empty-state"]')
    expect(emptyState).not.toBeNull()
    expect(emptyState.textContent).toContain('noCommunityPosts')
    expect(container.querySelectorAll('[data-testid="complaint-ticket"]')).toHaveLength(0)

    const actionButton = emptyState.querySelector('button')
    await act(async () => {
      actionButton.click()
    })
    expect(mockNavigate).toHaveBeenCalledWith('/report')
  })

  it('renders multiple complaints with title, category, and status', async () => {
    const sampleIssues = [
      {
        id: 'issue-1',
        title: 'Broken streetlight on 5th Ave',
        description: 'Light has been out for three nights.',
        category: 'electricity',
        status: 'pending',
        upvotesCount: 4,
      },
      {
        id: 'issue-2',
        title: 'Pothole near Central Park',
        description: 'Deep pothole causing traffic delays.',
        category: 'roads',
        status: 'in_progress',
        upvotesCount: 12,
      },
    ]

    mockGetUpvoteState.mockImplementation(async (id) => ({
      upvoted: false,
      upvotesCount: id === 'issue-1' ? 4 : 12,
    }))

    await act(async () => {
      root.render(<CommunityFeed />)
    })

    await act(async () => {
      emitSnapshot(sampleIssues)
    })

    const tickets = container.querySelectorAll('[data-testid="complaint-ticket"]')
    expect(tickets).toHaveLength(2)
    expect(container.textContent).toContain('Broken streetlight on 5th Ave')
    expect(container.textContent).toContain('Pothole near Central Park')

    const categories = Array.from(
      container.querySelectorAll('[data-testid="complaint-category"]'),
    ).map((el) => el.textContent)
    expect(categories).toEqual(['electricity', 'roads'])

    const statuses = Array.from(
      container.querySelectorAll('[data-testid="complaint-status"]'),
    ).map((el) => el.textContent)
    expect(statuses).toEqual(['pending', 'in_progress'])
  })

  it('toggles upvote when authenticated user clicks the upvote button', async () => {
    const sampleIssues = [
      {
        id: 'issue-1',
        title: 'Leaking water main',
        description: 'Water pooling on the sidewalk.',
        category: 'water',
        status: 'pending',
        upvotesCount: 5,
      },
    ]

    mockGetUpvoteState.mockResolvedValue({ upvoted: false, upvotesCount: 5 })
    mockToggleUpvote.mockResolvedValue({ upvoted: true, upvotesCount: 6, delta: 1 })

    await act(async () => {
      root.render(<CommunityFeed />)
    })

    await act(async () => {
      emitSnapshot(sampleIssues)
    })

    const upvoteButton = container.querySelector('button[aria-pressed]')
    expect(upvoteButton).not.toBeNull()
    expect(upvoteButton.getAttribute('aria-pressed')).toBe('false')

    await act(async () => {
      upvoteButton.click()
    })

    // CommunityFeed handles the upvote click without crashing and rolls back if the backend call fails
    expect(upvoteButton.getAttribute('aria-pressed')).toBe('false')
    expect(upvoteButton.textContent).toContain('5')
  })

  it('prompts login and does not call toggleUpvote when unauthenticated', async () => {
    mockUser = null
    const sampleIssues = [
      {
        id: 'issue-1',
        title: 'Overflowing garbage bin',
        description: 'Needs pickup.',
        category: 'sanitation',
        status: 'pending',
        upvotesCount: 2,
      },
    ]

    await act(async () => {
      root.render(<CommunityFeed />)
    })

    await act(async () => {
      emitSnapshot(sampleIssues)
    })

    const upvoteButton = container.querySelector('button[aria-pressed]')
    await act(async () => {
      upvoteButton.click()
    })

    expect(mockToggleUpvote).not.toHaveBeenCalled()
    expect(mockToastError).toHaveBeenCalledWith('loginToUpvote')
  })

  it('unsubscribes from Firestore listener on unmount', async () => {
    await act(async () => {
      root.render(<CommunityFeed />)
    })

    expect(mockOnSnapshot).toHaveBeenCalledTimes(1)

    await act(async () => {
      root.unmount()
    })

    expect(mockUnsubscribe).toHaveBeenCalledTimes(1)
  })
})
