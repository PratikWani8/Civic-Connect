// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { DashboardPage } from './DashboardPage'

const mockUser = vi.hoisted(() => ({ uid: 'citizen-1', name: 'Aarav' }))
const mockOnSnapshot = vi.hoisted(() => vi.fn())
const mockNavigate = vi.hoisted(() => vi.fn())

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  query: vi.fn(() => ({})),
  where: vi.fn(() => ({})),
  onSnapshot: mockOnSnapshot,
}))

vi.mock('@/firebase/services', () => ({ db: {} }))
vi.mock('@/firebase/snapshot', () => ({ isUnconfirmedEmpty: () => false }))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser }),
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}))

vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => createElement('div', props, children),
  },
}))

vi.mock('@/components/common/ConnectionErrorBanner', () => ({
  ConnectionErrorBanner: () => null,
}))

vi.mock('@/components/common/StatusBadge', () => ({
  StatusBadge: ({ status }) => createElement('span', null, status),
}))

vi.mock('@/components/citizen/VoiceComplaintsAnalytics', () => ({
  VoiceComplaintsAnalytics: () => null,
}))

vi.mock('@/components/citizen/CivicImpactScoreWidget', () => ({
  CivicImpactScoreWidget: () => null,
}))

vi.mock('@/components/citizen/EditComplaintModal', () => ({
  EditComplaintModal: () => null,
}))

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

function mountDashboard() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  act(() => {
    root.render(createElement(LanguageProvider, null, createElement(DashboardPage)))
  })

  return {
    container,
    unmount() {
      act(() => root.unmount())
      container.remove()
    },
  }
}

describe('DashboardPage memoized status counts and recent complaints', () => {
  let mounted
  let snapshotCallback

  beforeEach(() => {
    localStorage.setItem('civic-connect-language', 'en')
    mockOnSnapshot.mockReset().mockImplementation((_q, _opts, onNext) => {
      snapshotCallback = onNext
      return vi.fn()
    })
  })

  afterEach(() => {
    mounted?.unmount()
    mounted = null
    snapshotCallback = null
  })

  it('displays accurate status summary counts and updates when complaint data changes', async () => {
    mounted = mountDashboard()

    const docs = [
      { id: '1', data: () => ({ title: 'Pothole', status: 'Pending', createdAt: { seconds: 5 } }) },
      { id: '2', data: () => ({ title: 'Water leak', status: 'Reopened', createdAt: { seconds: 4 } }) },
      { id: '3', data: () => ({ title: 'Streetlight', status: 'In Progress', createdAt: { seconds: 3 } }) },
      { id: '4', data: () => ({ title: 'Garbage', status: 'Resolved', createdAt: { seconds: 2 } }) },
      { id: '5', data: () => ({ title: 'Drainage', status: 'Resolved', createdAt: { seconds: 1 } }) },
      { id: '6', data: () => ({ title: 'Old issue', status: 'Pending', createdAt: { seconds: 0 } }) },
    ]

    await act(async () => {
      snapshotCallback({ docs, metadata: { fromCache: false } })
    })

    // Total: 6, Resolved: 2, In Progress: 1, Pending (Pending + Reopened): 3
    expect(mounted.container.textContent).toContain('6')
    expect(mounted.container.textContent).toContain('2')
    expect(mounted.container.textContent).toContain('1')
    expect(mounted.container.textContent).toContain('3')

    // Recent list shows top 5, excluding the 6th
    expect(mounted.container.textContent).toContain('Pothole')
    expect(mounted.container.textContent).not.toContain('Old issue')

    // Update complaint data to empty
    await act(async () => {
      snapshotCallback({ docs: [], metadata: { fromCache: false } })
    })

    expect(mounted.container.textContent).not.toContain('Pothole')
  })
})
