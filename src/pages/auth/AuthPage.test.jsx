import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { AuthPage } from './AuthPage'

const mockLogin = vi.fn()
const mockRegister = vi.fn()
const mockResetPassword = vi.fn()
const mockNavigate = vi.fn()

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    login: mockLogin,
    register: mockRegister,
    resetPassword: mockResetPassword,
  }),
}))

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('react-hot-toast', () => ({
  default: {
    error: vi.fn(),
    success: vi.fn(),
  },
}))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root

function renderAuthPage() {
  act(() => {
    root.render(
      <MemoryRouter>
        <LanguageProvider>
          <AuthPage />
        </LanguageProvider>
      </MemoryRouter>
    )
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  vi.clearAllMocks()
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

describe('AuthPage (Issue #398)', () => {
  it('mounts and renders the authentication interface without throwing ReferenceError', () => {
    renderAuthPage()

    expect(container.textContent).toContain('CivicConnect')
    expect(container.textContent).toContain('Citizen Portal')
    expect(container.querySelector('input#email')).not.toBeNull()
    expect(container.querySelector('input#password')).not.toBeNull()
  })

  it('switches cleanly between Sign In, Sign Up, Forgot Password, and role tabs', () => {
    renderAuthPage()

    const signUpBtn = [...container.querySelectorAll('button')].find((btn) =>
      btn.textContent.includes('Sign Up')
    )
    act(() => {
      signUpBtn.click()
    })

    expect(container.querySelector('input#name')).not.toBeNull()
    expect(container.querySelector('input#confirm-password')).not.toBeNull()

    const officerBtn = [...container.querySelectorAll('button')].find(
      (btn) => btn.textContent.trim() === 'Officer'
    )
    act(() => {
      officerBtn.click()
    })

    // Officer role forces sign-in mode and hides sign-up tab
    expect(container.querySelector('input#name')).toBeNull()
    expect(container.textContent).not.toContain('Sign Up')

    const forgotBtn = [...container.querySelectorAll('button')].find((btn) =>
      btn.textContent.includes('Forgot password?')
    )
    act(() => {
      forgotBtn.click()
    })

    expect(container.querySelector('input#password')).toBeNull()
    expect(container.textContent).toContain('Send Reset Link')
  })

  it('handles login errors gracefully without unmounting or crashing', async () => {
    const toast = (await import('react-hot-toast')).default
    mockLogin.mockRejectedValueOnce({ code: 'auth/invalid-api-key' })

    renderAuthPage()

    const emailInput = container.querySelector('input#email')
    const passwordInput = container.querySelector('input#password')
    const form = container.querySelector('form')

    const setInputValue = (input, value) => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      ).set
      setter.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }

    act(() => {
      setInputValue(emailInput, 'citizen@example.com')
      setInputValue(passwordInput, 'secret123')
    })

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(mockLogin).toHaveBeenCalledWith('citizen@example.com', 'secret123')
    expect(toast.error).toHaveBeenCalledWith(
      'Firebase authentication is not properly configured for this environment.'
    )
    expect(container.querySelector('form')).not.toBeNull()
  })

  it('registers a citizen account successfully and covers registration/login error feedback clearly', async () => {
    const toast = (await import('react-hot-toast')).default

    const setInputValue = (selector, value) => {
      const input = container.querySelector(selector)
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      ).set
      setter.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }

    const submitForm = async () => {
      const form = container.querySelector('form')
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
    }

    renderAuthPage()

    // 1. Successful citizen login -> navigates to /dashboard
    mockLogin.mockResolvedValueOnce({ uid: 'u-1', role: 'citizen' })
    act(() => {
      setInputValue('input#email', ' citizen@example.com ')
      setInputValue('input#password', 'secret123')
    })
    await submitForm()
    expect(mockLogin).toHaveBeenCalledWith('citizen@example.com', 'secret123')
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard')

    // 2. Incorrect login credentials & network error
    mockLogin.mockRejectedValueOnce({ code: 'auth/wrong-password' })
    await submitForm()
    expect(toast.error).toHaveBeenLastCalledWith('Invalid email or password')

    mockLogin.mockRejectedValueOnce({ code: 'auth/network-request-failed' })
    await submitForm()
    expect(toast.error).toHaveBeenLastCalledWith('Network error. Please check your connection.')

    // 3. Switch to Citizen Sign Up
    const signUpBtn = [...container.querySelectorAll('button')].find((btn) =>
      btn.textContent.includes('Sign Up')
    )
    act(() => {
      signUpBtn.click()
    })

    // Client-side weak password rejection without calling Firebase
    act(() => {
      setInputValue('input#name', 'Test Citizen')
      setInputValue('input#email', 'newcitizen@example.com')
      setInputValue('input#password', '123')
      setInputValue('input#confirm-password', '123')
    })
    await submitForm()
    expect(mockRegister).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenLastCalledWith('Password must be at least 6 characters')

    // Firebase weak password, invalid email, existing email, and HTTP 400 API key errors
    act(() => {
      setInputValue('input#password', 'Secret123!')
      setInputValue('input#confirm-password', 'Secret123!')
    })

    mockRegister.mockRejectedValueOnce({ code: 'auth/email-already-in-use' })
    await submitForm()
    expect(toast.error).toHaveBeenLastCalledWith('An account with this email already exists')

    mockRegister.mockRejectedValueOnce({ code: 'auth/invalid-email' })
    await submitForm()
    expect(toast.error).toHaveBeenLastCalledWith('Please enter a valid email address')

    mockRegister.mockRejectedValueOnce({ code: 'auth/weak-password' })
    await submitForm()
    expect(toast.error).toHaveBeenLastCalledWith('Password must be at least 6 characters')

    mockRegister.mockRejectedValueOnce({
      code: 'auth/api-key-not-valid.-please-pass-a-valid-api-key.',
    })
    await submitForm()
    expect(toast.error).toHaveBeenLastCalledWith(
      'Firebase authentication is not properly configured for this environment.'
    )

    // 4. Successful citizen registration -> trims fields and redirects to /dashboard
    mockRegister.mockResolvedValueOnce({ uid: 'u-2', role: 'citizen' })
    act(() => {
      setInputValue('input#name', '  Test Citizen  ')
      setInputValue('input#email', '  newcitizen@example.com  ')
    })
    await submitForm()
    expect(mockRegister).toHaveBeenLastCalledWith({
      name: 'Test Citizen',
      email: 'newcitizen@example.com',
      password: 'Secret123!',
      role: 'citizen',
    })
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard')
    expect(container.querySelector('form')).not.toBeNull()
  })
})
