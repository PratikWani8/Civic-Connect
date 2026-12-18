import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { LanguageProvider } from '@/contexts/LanguageContext'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
let pageErrors = []

function onWindowError(event) {
  pageErrors.push(event.error || event.message)
}

async function waitForText(text, timeoutMs = 4000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (container?.textContent?.includes(text)) {
      return
    }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
  }
  throw new Error(`Timed out waiting for text "${text}". Current content: ${container?.textContent?.slice(0, 300)}`)
}

async function mountAppAt(path = '/') {
  window.history.replaceState({}, '', path)
  await act(async () => {
    root.render(<App />)
    await new Promise((resolve) => setTimeout(resolve, 30))
  })
}

beforeEach(() => {
  pageErrors = []
  window.addEventListener('error', onWindowError)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  window.removeEventListener('error', onWindowError)
  if (root) {
    act(() => {
      root.unmount()
    })
    root = null
  }
  container?.remove()
  container = null
  window.history.replaceState({}, '', '/')
  vi.restoreAllMocks()
})

describe('Landing Page <-> Auth Navigation & History Recovery (Issue #398)', () => {
  it('navigates from Get Started to /auth, back to /, forward to /auth, and via Sign In without blank screens', async () => {
    await mountAppAt('/')

    await waitForText('Better streets')
    expect(container.textContent).toContain('Get Started')
    expect(container.textContent).toContain('Sign In')

    // 1. Click Get Started -> /auth
    const getStartedButton = [...container.querySelectorAll('a button')].find((btn) =>
      btn.textContent.includes('Get Started')
    )
    expect(getStartedButton).toBeDefined()

    await act(async () => {
      getStartedButton.click()
    })

    await waitForText('Citizen Portal')
    expect(window.location.pathname).toBe('/auth')
    expect(container.querySelector('input#email')).not.toBeNull()
    expect(container.querySelector('input#password')).not.toBeNull()

    // 2. Browser Back -> /
    await act(async () => {
      window.history.back()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    await waitForText('Better streets')
    expect(window.location.pathname).toBe('/')

    // 3. Browser Forward -> /auth
    await act(async () => {
      window.history.forward()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    await waitForText('Citizen Portal')
    expect(window.location.pathname).toBe('/auth')

    // 4. Return to / and click Sign In -> /auth
    await act(async () => {
      window.history.back()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    await waitForText('Better streets')
    const signInLink = [...container.querySelectorAll('a')].find(
      (link) => link.textContent.trim() === 'Sign In'
    )
    expect(signInLink).toBeDefined()

    await act(async () => {
      signInLink.click()
    })

    await waitForText('Citizen Portal')
    expect(window.location.pathname).toBe('/auth')
    expect(pageErrors).toEqual([])
  })

  it('renders /auth directly on initial load or page refresh', async () => {
    await mountAppAt('/auth')

    await waitForText('Citizen Portal')
    expect(window.location.pathname).toBe('/auth')
    expect(container.querySelector('form')).not.toBeNull()
    expect(pageErrors).toEqual([])
  })

  it('recovers from a route render failure via ErrorBoundary when pressing browser Back', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    function BrokenAuthStub() {
      throw new Error('Simulated route failure')
    }

    function Harness() {
      const location = useLocation()
      return (
        <ErrorBoundary resetKey={`${location.pathname}${location.search}${location.hash}`}>
          <Routes>
            <Route
              path="/"
              element={
                <div>
                  <span>Landing Recovered</span>
                  <Link to="/broken">Go Broken</Link>
                </div>
              }
            />
            <Route path="/broken" element={<BrokenAuthStub />} />
          </Routes>
        </ErrorBoundary>
      )
    }

    window.history.replaceState({}, '', '/')
    act(() => {
      root.render(
        <BrowserRouter>
          <LanguageProvider>
            <Harness />
          </LanguageProvider>
        </BrowserRouter>
      )
    })

    expect(container.textContent).toContain('Landing Recovered')

    await act(async () => {
      container.querySelector('a').click()
    })

    expect(window.location.pathname).toBe('/broken')
    expect(container.textContent).toContain('Something went wrong')

    await act(async () => {
      window.history.back()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    expect(window.location.pathname).toBe('/')
    expect(container.textContent).toContain('Landing Recovered')
    expect(container.textContent).not.toContain('Something went wrong')
    consoleSpy.mockRestore()
  })
})
