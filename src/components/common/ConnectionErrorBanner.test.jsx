import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConnectionErrorBanner } from './ConnectionErrorBanner'

const translations = {
  connectionErrorTitle: 'Unable to connect',
  connectionErrorDescription: 'Please check your internet connection and try again.',
  retryConnection: 'Retry',
}

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => translations[key] ?? key,
  }),
}))

afterEach(() => {
  cleanup()
})

describe('ConnectionErrorBanner', () => {
  it('renders an alert with localized title, description, and retry button', () => {
    render(<ConnectionErrorBanner onRetry={vi.fn()} />)

    const alert = screen.getByRole('alert')
    expect(alert).toBeTruthy()
    expect(screen.getByText(translations.connectionErrorTitle)).toBeTruthy()
    expect(screen.getByText(translations.connectionErrorDescription)).toBeTruthy()
    expect(
      screen.getByRole('button', { name: translations.retryConnection }),
    ).toBeTruthy()
  })

  it('calls onRetry once when the retry button is clicked', () => {
    const onRetry = vi.fn()

    render(<ConnectionErrorBanner onRetry={onRetry} />)

    fireEvent.click(screen.getByRole('button', { name: translations.retryConnection }))

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('renders a native button element that supports keyboard activation', () => {
    const onRetry = vi.fn()

    render(<ConnectionErrorBanner onRetry={onRetry} />)

    const retryButton = screen.getByRole('button', { name: translations.retryConnection })
    expect(retryButton.tagName).toBe('BUTTON')

    retryButton.focus()
    expect(document.activeElement).toBe(retryButton)

    fireEvent.keyDown(retryButton, { key: 'Enter', code: 'Enter' })
    fireEvent.click(retryButton)
    fireEvent.keyDown(retryButton, { key: ' ', code: 'Space' })
    fireEvent.click(retryButton)

    expect(onRetry).toHaveBeenCalledTimes(2)
  })

  it('marks decorative WifiOff and RefreshCw icons as aria-hidden', () => {
    render(<ConnectionErrorBanner onRetry={vi.fn()} />)

    const alert = screen.getByRole('alert')
    const icons = alert.querySelectorAll('svg')

    expect(icons).toHaveLength(2)
    icons.forEach((icon) => {
      expect(icon.getAttribute('aria-hidden')).toBe('true')
    })
  })
})
