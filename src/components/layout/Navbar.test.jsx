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
const mockOpenSearch = vi.fn()
const mockSetLanguage = vi.fn()
const mockLogout = vi.fn()
const mockUnsubscribe = vi.fn()
const mockOnSnapshot = vi.fn()
const mockT = (key) => key

let mockUser = { uid: 'user-1', name: 'Asha', email: 'asha@example.com', role: 'citizen' }

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'notifications-col'),
  query: vi.fn(() => 'notifications-query'),
  where: vi.fn(() => 'where-clause'),
  onSnapshot: (...args) => mockOnSnapshot(...args),
}))

vi.mock('@/firebase/services', () => ({
  db: {},
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    logout: mockLogout,
  }),
}))

vi.mock('@/contexts/SpotlightContext', () => ({
  useSpotlightSearch: () => ({
    openSearch: mockOpenSearch,
  }),
}))

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'en',
    setLanguage: mockSetLanguage,
    t: mockT,
  }),
}))

vi.mock('@/components/common/ThemeToggle', () => ({
  ThemeToggle: () => <button type="button" data-testid="theme-toggle">Theme</button>,
}))

vi.mock('@/components/common/UserAvatar', () => ({
  UserAvatar: ({ name }) => <span data-testid="user-avatar">{name}</span>,
}))

vi.mock('@/firebase/notificationPreferences', () => ({
  loadNotificationPreferences: vi.fn().mockResolvedValue({}),
  saveNotificationPreferences: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/utils/notificationAudio', () => ({
  playNotificationSound: vi.fn(),
}))

vi.mock('@/firebase/notifications', () => ({
  showNativeNotification: vi.fn(),
  getPushPermissionStatus: vi.fn(() => 'default'),
  requestPushPermission: vi.fn(),
  applyAdminReceipts: vi.fn((list) => list),
  subscribeAdminReceipts: vi.fn(() => vi.fn()),
  markAdminNotificationsAsRead: vi.fn(),
}))

vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }) => <>{children}</>,
  DropdownMenuContent: ({ children }) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onClick }) => (
    <button type="button" onClick={onClick}>{children}</button>
  ),
  DropdownMenuLabel: ({ children }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
}))

import { Navbar } from './Navbar'

let container
let root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  mockUser = { uid: 'user-1', name: 'Asha', email: 'asha@example.com', role: 'citizen' }
  mockNavigate.mockReset()
  mockOpenSearch.mockReset()
  mockSetLanguage.mockReset()
  mockLogout.mockReset()
  mockUnsubscribe.mockReset()
  mockOnSnapshot.mockReset()
  mockOnSnapshot.mockReturnValue(mockUnsubscribe)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  vi.restoreAllMocks()
})

describe('Navbar', () => {
  it('renders navigation menu button and invokes onMenuClick', () => {
    const onMenuClick = vi.fn()

    act(() => {
      root.render(<Navbar onMenuClick={onMenuClick} />)
    })

    const menuButton = container.querySelector('button[aria-label="openNavigation"]')
    expect(menuButton).not.toBeNull()

    act(() => {
      menuButton.click()
    })

    expect(onMenuClick).toHaveBeenCalledTimes(1)
  })

  it('renders search, theme toggle, and language controls', () => {
    act(() => {
      root.render(<Navbar onMenuClick={vi.fn()} />)
    })

    const searchButton = container.querySelector('button[aria-label="searchReports"]')
    expect(searchButton).not.toBeNull()
    act(() => {
      searchButton.click()
    })
    expect(mockOpenSearch).toHaveBeenCalledTimes(1)

    expect(container.querySelector('[data-testid="theme-toggle"]')).not.toBeNull()

    const langGroup = container.querySelector('[aria-label="language"]')
    expect(langGroup).not.toBeNull()
    const langButtons = langGroup.querySelectorAll('button')
    expect(langButtons).toHaveLength(2)
    const hiButton = langButtons[1]
    act(() => {
      hiButton.click()
    })
    expect(mockSetLanguage).toHaveBeenCalledWith('hi')
  })

  it('renders authenticated user controls and subscribes to notifications', () => {
    act(() => {
      root.render(<Navbar onMenuClick={vi.fn()} />)
    })

    expect(mockOnSnapshot).toHaveBeenCalledTimes(1)
    expect(container.querySelector('button[aria-label="viewNotifications"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Asha"]')).not.toBeNull()
  })

  it('does not subscribe to notifications when unauthenticated', () => {
    mockUser = null

    act(() => {
      root.render(<Navbar onMenuClick={vi.fn()} />)
    })

    expect(mockOnSnapshot).not.toHaveBeenCalled()
  })
})
