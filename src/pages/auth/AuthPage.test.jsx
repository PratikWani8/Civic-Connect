// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { AuthPage } from './AuthPage'

const mockAuth = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  resetPassword: vi.fn(),
}))

const mockNavigate = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockAuth,
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}))

vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }) => createElement('div', props, children),
  },
}))

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

function mountAuthPage() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  act(() => {
    root.render(createElement(LanguageProvider, null, createElement(AuthPage)))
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

describe('AuthPage email sanitization and validation', () => {
  let mounted

  beforeEach(() => {
    localStorage.setItem('civic-connect-language', 'en')
    mockAuth.login.mockReset().mockResolvedValue({ role: 'citizen' })
    mockAuth.register.mockReset().mockResolvedValue()
    mockAuth.resetPassword.mockReset().mockResolvedValue()
    mockNavigate.mockReset()
  })

  afterEach(() => {
    mounted?.unmount()
    mounted = null
  })

  it('trims whitespace from email before calling login on sign-in', async () => {
    mounted = mountAuthPage()
    const emailInput = mounted.container.querySelector('#email')
    const passwordInput = mounted.container.querySelector('#password')
    const form = mounted.container.querySelector('form')

    await act(async () => {
      setInputValue(emailInput, '  Citizen@Example.com  ')
      setInputValue(passwordInput, 'secret123')
    })

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })

    expect(mockAuth.login).toHaveBeenCalledWith('Citizen@Example.com', 'secret123')
  })

  it('trims whitespace from email before calling resetPassword on password reset', async () => {
    mounted = mountAuthPage()
    const forgotBtn = Array.from(mounted.container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Forgot password')
    )

    await act(async () => {
      forgotBtn.click()
    })

    const emailInput = mounted.container.querySelector('#email')
    const form = mounted.container.querySelector('form')

    await act(async () => {
      setInputValue(emailInput, '  user@example.com  ')
    })

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })

    expect(mockAuth.resetPassword).toHaveBeenCalledWith('user@example.com')
  })

  it('shows accessible role="alert" error for invalid sign-in email, rejects whitespace-only, and clears on correction', async () => {
    mounted = mountAuthPage()
    const emailInput = mounted.container.querySelector('#email')
    const passwordInput = mounted.container.querySelector('#password')
    const form = mounted.container.querySelector('form')

    await act(async () => {
      setInputValue(emailInput, '   ')
      setInputValue(passwordInput, 'secret123')
    })

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(mockAuth.login).not.toHaveBeenCalled()
    expect(emailInput.getAttribute('aria-invalid')).toBe('true')
    expect(emailInput.getAttribute('aria-describedby')).toBe('email-error')
    expect(mounted.container.querySelector('#email-error')?.getAttribute('role')).toBe('alert')

    await act(async () => {
      setInputValue(emailInput, 'not-an-email')
    })

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(mockAuth.login).not.toHaveBeenCalled()
    expect(mounted.container.querySelector('#email-error')?.getAttribute('role')).toBe('alert')

    await act(async () => {
      setInputValue(emailInput, 'valid@example.com')
    })

    expect(emailInput.getAttribute('aria-invalid')).toBeNull()
    expect(mounted.container.querySelector('#email-error')).toBeNull()

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })

    expect(mockAuth.login).toHaveBeenCalledWith('valid@example.com', 'secret123')
  })

  it('shows role="alert" error for invalid password-reset email and does not call resetPassword', async () => {
    mounted = mountAuthPage()
    const forgotBtn = Array.from(mounted.container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Forgot password')
    )

    await act(async () => {
      forgotBtn.click()
    })

    const emailInput = mounted.container.querySelector('#email')
    const form = mounted.container.querySelector('form')

    await act(async () => {
      setInputValue(emailInput, 'bad-email')
    })

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(mockAuth.resetPassword).not.toHaveBeenCalled()
    expect(emailInput.getAttribute('aria-invalid')).toBe('true')
    expect(mounted.container.querySelector('#email-error')?.getAttribute('role')).toBe('alert')
  })
})
