import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockNavigate = vi.fn()
const mockLogout = vi.fn()
const mockT = (key) => key

let mockUser = { uid: 'user-1', name: 'Asha', role: 'citizen' }

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    logout: mockLogout,
  }),
}))

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: mockT,
  }),
}))

vi.mock('framer-motion', () => ({
  motion: {
    button: ({ children, whileTap: _whileTap, ...props }) => (
      <button {...props}>{children}</button>
    ),
  },
}))

import { Sidebar } from './Sidebar'

function renderSidebar({ initialEntry = '/dashboard', className } = {}) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Sidebar className={className} />
    </MemoryRouter>
  )
}

describe('Sidebar', () => {
  beforeEach(() => {
    mockUser = { uid: 'user-1', name: 'Asha', role: 'citizen' }
    mockNavigate.mockReset()
    mockLogout.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  describe('Navigation rendering', () => {
    it('renders the sidebar with aside and nav landmarks and brand title', () => {
      renderSidebar()

      expect(screen.getByRole('complementary')).toBeTruthy()
      expect(
        screen.getByRole('navigation', { name: 'primaryNavigation' })
      ).toBeTruthy()
      expect(screen.getByText('CivicConnect')).toBeTruthy()
    })

    it('renders expected citizen navigation links with correct labels and destinations', () => {
      renderSidebar()

      const expectedLinks = [
        { label: 'dashboard', href: '/dashboard' },
        { label: 'newComplaint', href: '/report' },
        { label: 'myReports', href: '/my-reports' },
        { label: 'notifications', href: '/notifications' },
        { label: 'profile', href: '/profile' },
        { label: 'helpSupport', href: '/help' },
      ]

      for (const { label, href } of expectedLinks) {
        const link = screen.getByRole('link', { name: label })
        expect(link).toBeTruthy()
        expect(link.getAttribute('href')).toBe(href)
      }
    })
  })

  describe('Active route highlighting', () => {
    it('applies active styling and aria-current to the active route only', () => {
      renderSidebar({ initialEntry: '/my-reports' })

      const activeLink = screen.getByRole('link', { name: 'myReports' })
      const inactiveLink = screen.getByRole('link', { name: 'dashboard' })

      expect(activeLink.getAttribute('aria-current')).toBe('page')
      expect(activeLink.className).toContain('bg-sidebar-active')
      expect(activeLink.className).toContain('text-sidebar-text-active')

      expect(inactiveLink.getAttribute('aria-current')).toBeNull()
      expect(inactiveLink.className).not.toContain('bg-sidebar-active')
      expect(inactiveLink.className).toContain('text-sidebar-text')
    })

    it('updates active highlighting when rendered at a different route', () => {
      renderSidebar({ initialEntry: '/profile' })

      const profileLink = screen.getByRole('link', { name: 'profile' })
      const reportsLink = screen.getByRole('link', { name: 'myReports' })

      expect(profileLink.getAttribute('aria-current')).toBe('page')
      expect(profileLink.className).toContain('bg-sidebar-active')
      expect(reportsLink.getAttribute('aria-current')).toBeNull()
    })
  })

  describe('Role-based navigation', () => {
    it('renders admin-specific links and hides citizen/officer links for admin role', () => {
      mockUser = { uid: 'admin-1', name: 'Admin', role: 'admin' }
      renderSidebar({ initialEntry: '/admin/dashboard' })

      const adminLinks = [
        { label: 'dashboard', href: '/admin/dashboard' },
        { label: 'manageReports', href: '/admin/reports' },
        { label: 'emergencyBroadcasts', href: '/admin/broadcasts' },
        { label: 'notifications', href: '/admin/notifications' },
        { label: 'settings', href: '/admin/settings' },
      ]

      for (const { label, href } of adminLinks) {
        const link = screen.getByRole('link', { name: label })
        expect(link.getAttribute('href')).toBe(href)
      }

      expect(screen.queryByRole('link', { name: 'newComplaint' })).toBeNull()
      expect(screen.queryByRole('link', { name: 'myReports' })).toBeNull()
      expect(screen.queryByRole('link', { name: 'helpSupport' })).toBeNull()
    })

    it('does not render admin links for citizen role', () => {
      mockUser = { uid: 'user-1', name: 'Asha', role: 'citizen' }
      renderSidebar({ initialEntry: '/dashboard' })

      expect(screen.queryByRole('link', { name: 'manageReports' })).toBeNull()
      expect(screen.queryByRole('link', { name: 'emergencyBroadcasts' })).toBeNull()
      expect(screen.queryByRole('link', { name: 'settings' })).toBeNull()
    })
  })

  describe('Edge cases and actions', () => {
    it('falls back to citizen links when user is null', () => {
      mockUser = null
      renderSidebar({ initialEntry: '/dashboard' })

      expect(screen.getByRole('link', { name: 'dashboard' }).getAttribute('href')).toBe(
        '/dashboard'
      )
      expect(screen.getByRole('link', { name: 'newComplaint' })).toBeTruthy()
      expect(screen.queryByRole('link', { name: 'manageReports' })).toBeNull()
    })

    it('applies custom className to the aside element', () => {
      renderSidebar({ className: 'custom-sidebar-class' })

      expect(screen.getByRole('complementary').className).toContain('custom-sidebar-class')
    })

    it('calls logout and navigates to /auth when logout button is clicked', async () => {
      renderSidebar()

      fireEvent.click(screen.getByRole('button', { name: 'logout' }))

      await waitFor(() => {
        expect(mockLogout).toHaveBeenCalledTimes(1)
        expect(mockNavigate).toHaveBeenCalledWith('/auth')
      })
    })
  })
})
