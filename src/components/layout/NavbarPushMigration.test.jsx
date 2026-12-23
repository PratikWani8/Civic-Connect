// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Navbar } from './Navbar'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  user: { uid: 'citizen-legacy-1', role: 'citizen', name: 'Citizen' },
  permissionStatus: 'granted',
  preferences: { sound: true, push: true, emailDigest: true },
  requestPushPermission: vi.fn().mockResolvedValue({ status: 'granted', token: 'renewed-token' }),
  getRegistrations: vi.fn(),
}))

vi.mock('@/firebase/complaintReferences', () => ({
  resolveCitizenComplaintDocumentId: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
}))

vi.mock('@/firebase/services', () => ({
  db: {},
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mocks.user, logout: vi.fn() }),
}))

vi.mock('@/contexts/SpotlightContext', () => ({
  useSpotlightSearch: () => ({ openSearch: vi.fn() }),
}))

vi.mock('@/components/common/ThemeToggle', () => ({
  ThemeToggle: () => null,
}))

vi.mock('@/components/common/UserAvatar', () => ({
  UserAvatar: () => null,
}))

vi.mock('@/components/ui/button', () => ({
  Button: ({ children, ...props }) => <button {...props}>{children}</button>,
}))

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'en', setLanguage: vi.fn(), t: (key) => key }),
}))

vi.mock('@/firebase/notificationPreferences', () => ({
  loadNotificationPreferences: vi.fn(async () => mocks.preferences),
  saveNotificationPreferences: vi.fn(),
}))

vi.mock('@/utils/notificationAudio', () => ({
  playNotificationSound: vi.fn(),
}))

vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }) => <div>{children}</div>,
  DropdownMenuItem: ({ children, ...props }) => <div {...props}>{children}</div>,
  DropdownMenuLabel: ({ children }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuTrigger: ({ children }) => <div>{children}</div>,
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}))

vi.mock('react-hot-toast', () => ({
  default: vi.fn(),
}))

vi.mock('@/firebase/notifications', () => ({
  showNativeNotification: vi.fn(),
  getPushPermissionStatus: () => mocks.permissionStatus,
  requestPushPermission: (...args) => mocks.requestPushPermission(...args),
  applyAdminReceipts: vi.fn((list) => list),
  subscribeAdminReceipts: vi.fn(() => vi.fn()),
  markAdminNotificationsAsRead: vi.fn(),
}))

describe('Navbar scoped FCM push token migration (Issue #398)', () => {
  let container
  let root
  let storageMap

  beforeEach(() => {
    storageMap = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key) => (storageMap.has(key) ? storageMap.get(key) : null),
      setItem: (key, value) => storageMap.set(key, String(value)),
    })

    mocks.user = { uid: 'citizen-legacy-1', role: 'citizen', name: 'Citizen' }
    mocks.permissionStatus = 'granted'
    mocks.preferences = { sound: true, push: true, emailDigest: true }
    mocks.requestPushPermission.mockClear()
    mocks.getRegistrations.mockReset()

    Object.defineProperty(globalThis.navigator, 'serviceWorker', {
      value: { getRegistrations: mocks.getRegistrations },
      configurable: true,
    })

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    if (root) {
      act(() => {
        root.unmount()
      })
      root = null
    }
    container?.remove()
    container = null
    vi.unstubAllGlobals()
  })

  it('renews the push token under the scoped FCM worker when an existing push subscriber lacks the new scope registration', async () => {
    mocks.getRegistrations.mockResolvedValue([
      { scope: 'https://civic-connect.example/' },
    ])

    await act(async () => {
      root.render(<Navbar onMenuClick={vi.fn()} />)
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(mocks.requestPushPermission).toHaveBeenCalledTimes(1)
    expect(mocks.requestPushPermission).toHaveBeenCalledWith('citizen-legacy-1')
  })

  it('skips redundant renewal when the scoped FCM worker registration and sync marker are both present', async () => {
    mocks.getRegistrations.mockResolvedValue([
      { scope: 'https://civic-connect.example/' },
      { scope: 'https://civic-connect.example/firebase-cloud-messaging-push-scope' },
    ])
    storageMap.set('civic-connect-fcm-scope-v1-citizen-legacy-1', '1')

    await act(async () => {
      root.render(<Navbar onMenuClick={vi.fn()} />)
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(mocks.requestPushPermission).not.toHaveBeenCalled()
  })

  it('does not re-register push when user push preference is disabled', async () => {
    mocks.getRegistrations.mockResolvedValue([])
    mocks.preferences = { sound: true, push: false, emailDigest: true }

    await act(async () => {
      root.render(<Navbar onMenuClick={vi.fn()} />)
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(mocks.requestPushPermission).not.toHaveBeenCalled()
  })
})
