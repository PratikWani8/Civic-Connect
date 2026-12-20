import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProtectedRoute } from './ProtectedRoute'

const mockUseAuth = vi.fn()

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}))

const translations = {
  verifyingAuthentication: 'Verifying authentication',
  pleaseWait: 'Please wait',
}

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => translations[key] ?? key,
  }),
}))

function LocationObserver({ label }) {
  const location = useLocation()
  return (
    <div data-testid="redirect-target">
      <span>{label}</span>
      <span data-testid="redirect-pathname">{location.pathname}</span>
      <span data-testid="redirect-from">{location.state?.from?.pathname ?? ''}</span>
    </div>
  )
}

function renderProtectedRoute({ initialEntry = '/protected', requiredRole } = {}) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/protected"
          element={(
            <ProtectedRoute requiredRole={requiredRole}>
              <div>Protected Content</div>
            </ProtectedRoute>
          )}
        />
        <Route path="/auth" element={<LocationObserver label="Auth Page" />} />
        <Route path="/admin/dashboard" element={<LocationObserver label="Admin Dashboard" />} />
        <Route path="/dashboard" element={<LocationObserver label="Citizen Dashboard" />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockUseAuth.mockReset()
})

afterEach(() => {
  cleanup()
})

describe('ProtectedRoute', () => {
  it('renders loading status with localized aria-label and hides children while loading', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: true })

    renderProtectedRoute()

    const status = screen.getByRole('status', { name: translations.verifyingAuthentication })
    expect(status).toBeTruthy()
    expect(screen.queryByText('Protected Content')).toBeNull()
  })

  it('redirects unauthenticated users to /auth and preserves original location in state', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false })

    renderProtectedRoute({ initialEntry: '/protected' })

    expect(screen.getByText('Auth Page')).toBeTruthy()
    expect(screen.getByTestId('redirect-pathname').textContent).toBe('/auth')
    expect(screen.getByTestId('redirect-from').textContent).toBe('/protected')
    expect(screen.queryByText('Protected Content')).toBeNull()
  })

  it('redirects admin users to /admin/dashboard when requiredRole does not match', () => {
    mockUseAuth.mockReturnValue({ user: { id: '1', role: 'admin' }, loading: false })

    renderProtectedRoute({ requiredRole: 'citizen' })

    expect(screen.getByText('Admin Dashboard')).toBeTruthy()
    expect(screen.getByTestId('redirect-pathname').textContent).toBe('/admin/dashboard')
    expect(screen.queryByText('Protected Content')).toBeNull()
  })

  it('redirects non-admin users to /dashboard when requiredRole does not match', () => {
    mockUseAuth.mockReturnValue({ user: { id: '2', role: 'citizen' }, loading: false })

    renderProtectedRoute({ requiredRole: 'admin' })

    expect(screen.getByText('Citizen Dashboard')).toBeTruthy()
    expect(screen.getByTestId('redirect-pathname').textContent).toBe('/dashboard')
    expect(screen.queryByText('Protected Content')).toBeNull()
  })

  it('renders protected children when user role matches requiredRole', () => {
    mockUseAuth.mockReturnValue({ user: { id: '3', role: 'admin' }, loading: false })

    renderProtectedRoute({ requiredRole: 'admin' })

    expect(screen.getByText('Protected Content')).toBeTruthy()
    expect(screen.queryByTestId('redirect-target')).toBeNull()
  })

  it('renders protected children for any authenticated user when requiredRole is omitted', () => {
    mockUseAuth.mockReturnValue({ user: { id: '4', role: 'citizen' }, loading: false })

    renderProtectedRoute()

    expect(screen.getByText('Protected Content')).toBeTruthy()
    expect(screen.queryByTestId('redirect-target')).toBeNull()
  })
})
