// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { ProfilePage } from './ProfilePage'

const mockAuth = vi.hoisted(() => ({
  user: {
    uid: 'user-1',
    name: 'Aarav Sharma',
    email: 'aarav@example.com',
    role: 'citizen',
  },
  updateUserProfile: vi.fn(),
}))

const mockGetDoc = vi.hoisted(() => vi.fn())
const mockLoadNotificationPreferences = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockAuth,
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})),
  getDoc: mockGetDoc,
}))

vi.mock('@/firebase/services', () => ({
  db: {},
}))

vi.mock('@/firebase/notifications', () => ({
  getPushPermissionStatus: () => 'default',
  requestPushPermission: vi.fn(),
}))

vi.mock('@/firebase/notificationPreferences', () => ({
  DEFAULT_NOTIFICATION_PREFERENCES: { sound: true, email: true, push: false },
  loadNotificationPreferences: mockLoadNotificationPreferences,
  saveNotificationPreferences: vi.fn(),
}))

vi.mock('@/hooks/useCivicGamification', () => ({
  useCivicGamification: () => ({
    badges: [],
    score: { monthName: 'December' },
    level: { title: 'Civic Explorer' },
    stats: {},
    leaderboard: [],
    currentUserRank: null,
    loading: false,
  }),
}))

vi.mock('@/components/common/PageHeader', () => ({
  PageHeader: ({ title }) => createElement('h1', null, title),
}))

vi.mock('@/components/citizen/BadgesShowcaseCard', () => ({
  BadgesShowcaseCard: () => null,
}))

vi.mock('@/components/citizen/CivicChampionLeaderboardCard', () => ({
  CivicChampionLeaderboardCard: () => null,
}))

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

async function mountProfilePage() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(LanguageProvider, null, createElement(ProfilePage)))
    await Promise.resolve()
  })

  return {
    container,
    unmount() {
      act(() => root.unmount())
      container.remove()
    },
  }
}

function setInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  ).set
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('ProfilePage', () => {
  let mounted

  beforeEach(() => {
    localStorage.setItem('civic-connect-language', 'en')
    mockAuth.updateUserProfile.mockReset().mockResolvedValue()
    mockLoadNotificationPreferences.mockReset().mockResolvedValue({
      sound: true,
      email: true,
      push: false,
    })
    mockGetDoc.mockReset().mockResolvedValue({
      exists: () => true,
      data: () => ({
        name: 'Aarav Sharma',
        phone: '+91 9876543210',
        address: 'MG Road, Pune',
      }),
    })
  })

  afterEach(() => {
    mounted?.unmount()
    mounted = null
  })

  it('validates display name (empty and whitespace-only) and clears error on correction', async () => {
    mounted = await mountProfilePage()
    const nameInput = mounted.container.querySelector('#fullName')
    const form = mounted.container.querySelector('form')

    await act(async () => {
      setInputValue(nameInput, '   ')
    })
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(mockAuth.updateUserProfile).not.toHaveBeenCalled()
    expect(nameInput.getAttribute('aria-invalid')).toBe('true')
    expect(nameInput.getAttribute('aria-describedby')).toBe('fullName-error')
    expect(mounted.container.querySelector('#fullName-error')?.getAttribute('role')).toBe('alert')

    await act(async () => {
      setInputValue(nameInput, 'Aarav S.')
    })

    expect(nameInput.getAttribute('aria-invalid')).toBeNull()
    expect(mounted.container.querySelector('#fullName-error')).toBeNull()
  })

  it('validates optional phone field and prevents submission when invalid', async () => {
    mounted = await mountProfilePage()
    const phoneInput = mounted.container.querySelector('#phone')
    const form = mounted.container.querySelector('form')

    await act(async () => {
      setInputValue(phoneInput, 'abc')
    })
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(mockAuth.updateUserProfile).not.toHaveBeenCalled()
    expect(phoneInput.getAttribute('aria-invalid')).toBe('true')
    expect(phoneInput.getAttribute('aria-describedby')).toBe('phone-error')
    expect(mounted.container.querySelector('#phone-error')?.getAttribute('role')).toBe('alert')

    await act(async () => {
      setInputValue(phoneInput, '')
    })

    expect(phoneInput.getAttribute('aria-invalid')).toBeNull()
    expect(mounted.container.querySelector('#phone-error')).toBeNull()
  })

  it('tracks unsaved changes, hides when restored, resets on save, and keeps dirty state on failure', async () => {
    mounted = await mountProfilePage()
    const nameInput = mounted.container.querySelector('#fullName')
    const form = mounted.container.querySelector('form')

    expect(mounted.container.textContent).not.toContain('Unsaved changes')

    await act(async () => {
      setInputValue(nameInput, 'Aarav Updated')
    })
    expect(mounted.container.textContent).toContain('Unsaved changes')

    await act(async () => {
      setInputValue(nameInput, 'Aarav Sharma')
    })
    expect(mounted.container.textContent).not.toContain('Unsaved changes')

    await act(async () => {
      setInputValue(nameInput, 'Aarav Updated')
    })
    expect(mounted.container.textContent).toContain('Unsaved changes')

    mockAuth.updateUserProfile.mockRejectedValueOnce(new Error('Save failed'))
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(mounted.container.textContent).toContain('Unsaved changes')

    mockAuth.updateUserProfile.mockResolvedValueOnce()
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(mockAuth.updateUserProfile).toHaveBeenCalledWith({
      name: 'Aarav Updated',
      phone: '+91 9876543210',
      address: 'MG Road, Pune',
    })
    expect(mounted.container.textContent).not.toContain('Unsaved changes')
  })
})
