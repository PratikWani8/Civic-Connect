// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { ComplaintConfirmationPage } from './ComplaintConfirmationPage'

const mockNavigate = vi.hoisted(() => vi.fn())
const mockLocation = vi.hoisted(() => ({ state: null }))

vi.mock('react-router-dom', () => ({
  useLocation: () => mockLocation,
  useNavigate: () => mockNavigate,
}))

vi.mock('@/components/common/PageHeader', () => ({
  PageHeader: ({ title, description }) =>
    createElement('div', null, createElement('h1', null, title), createElement('p', null, description)),
}))

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

function mountConfirmationPage() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  act(() => {
    root.render(createElement(LanguageProvider, null, createElement(ComplaintConfirmationPage)))
  })

  return {
    container,
    unmount() {
      act(() => root.unmount())
      container.remove()
    },
  }
}

describe('ComplaintConfirmationPage', () => {
  let mounted

  beforeEach(() => {
    localStorage.setItem('civic-connect-language', 'en')
    mockNavigate.mockReset()
    mockLocation.state = null
  })

  afterEach(() => {
    mounted?.unmount()
    mounted = null
  })

  it('displays the submitted complaint reference ID, title, heading, and success message', () => {
    mockLocation.state = {
      complaintId: 'CMP-2026-0042',
      issueId: 'issue-42',
      title: 'Broken streetlight on 5th Ave',
    }

    mounted = mountConfirmationPage()

    expect(mounted.container.textContent).toContain('Complaint Submitted')
    expect(mounted.container.textContent).toContain('Thank you for reporting!')
    expect(mounted.container.textContent).toContain('CMP-2026-0042')
    expect(mounted.container.textContent).toContain('Broken streetlight on 5th Ave')
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('redirects to /my-reports when route state is missing', () => {
    mockLocation.state = null

    mounted = mountConfirmationPage()

    expect(mounted.container.innerHTML).toBe('')
    expect(mockNavigate).toHaveBeenCalledWith('/my-reports', { replace: true })
  })

  it('navigates to /report/:issueId and /my-reports when navigation buttons are clicked', async () => {
    mockLocation.state = {
      complaintId: 'CMP-2026-0042',
      issueId: 'issue-42',
    }

    mounted = mountConfirmationPage()

    const buttons = Array.from(mounted.container.querySelectorAll('button'))
    const trackButton = buttons.find((b) => b.textContent?.includes('Track Complaint'))
    const myReportsButton = buttons.find((b) => b.textContent?.includes('My Reports'))

    expect(trackButton).toBeDefined()
    expect(myReportsButton).toBeDefined()

    await act(async () => {
      trackButton.click()
    })
    expect(mockNavigate).toHaveBeenCalledWith('/report/issue-42')

    await act(async () => {
      myReportsButton.click()
    })
    expect(mockNavigate).toHaveBeenCalledWith('/my-reports')
  })
})
