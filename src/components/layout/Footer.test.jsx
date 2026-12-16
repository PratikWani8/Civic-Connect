
// @vitest-environment jsdom

globalThis.IS_REACT_ACT_ENVIRONMENT = true

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Footer } from './Footer'
import { BackToTop } from '@/components/common/BackToTop'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { DEFAULT_OFFICE_HOURS } from '@/data/municipalData'
import { DEFAULT_MUNICIPAL_WARDS } from '@/utils/spotlightSearch'

describe('Footer Component', () => {
  let container
  let root

  beforeEach(() => {
    localStorage.setItem('civic-connect-language', 'en')

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  const renderFooter = (props = {}) => {
    act(() => {
      root.render(
        <LanguageProvider>
          <MemoryRouter>
            <Footer {...props} />
          </MemoryRouter>
        </LanguageProvider>
      )
    })
  }

  function openDetail(label) {
    const button = Array.from(container.querySelectorAll('button')).find(
      (item) => item.textContent === label
    )
    expect(button).toBeDefined()
    act(() => button.click())
    return document.body.querySelector('[role="dialog"]')
  }

  it('groups the municipal footer into four sections', () => {
    renderFooter()
    expect(container.querySelector('footer').getAttribute('aria-label')).toBe('Municipal Portal Footer')
    expect(Array.from(container.querySelectorAll('h3'), (h) => h.textContent)).toEqual([
      'CivicConnect', 'Citizen services', 'Municipal support', 'Legal & policy',
    ])
    expect(container.textContent).toContain('Municipal Grievance Portal')
    expect(container.textContent).toContain(new Date().getFullYear().toString())
  })

  it('keeps service and support destinations accessible without duplicate tracking links', () => {
    renderFooter()
    const links = Array.from(container.querySelectorAll('a'))
    const routes = Object.fromEntries(links.map((a) => [a.textContent, a.getAttribute('href')]))
    expect(routes).toMatchObject({
      'File a Grievance': '/report',
      'Track a complaint': '/my-reports',
      'Help & support': '/help',
      'Citizen Dashboard': '/dashboard',
      'Citizen Notifications': '/notifications',
      'Citizen Profile & Civic Karma': '/profile',
      'Privacy Policy': '/help',
      'Terms and Conditions': '/help',
      'admin_contact@civic.in': 'mailto:admin_contact@civic.in',
    })
    expect(links.filter((a) => a.getAttribute('href') === '/my-reports')).toHaveLength(1)
  })

  it('discloses sample hours with readable time ranges', () => {
    renderFooter()
    expect(container.textContent).not.toContain('09:30')
    const dialog = openDetail('Zonal Office Hours')
    expect(dialog.textContent).toContain(DEFAULT_OFFICE_HOURS.title)
    expect(dialog.textContent).toContain(DEFAULT_OFFICE_HOURS.weekdays)
    expect(dialog.textContent).toContain(DEFAULT_OFFICE_HOURS.saturday)
    expect(dialog.textContent).toContain(DEFAULT_OFFICE_HOURS.sunday)
    expect(dialog.textContent).toContain('Available 24x7 via CivicConnect Portal')
  })

  it('handles missing hours and an empty directory', () => {
    renderFooter({ officeHours: null, wards: [] })
    expect(container.textContent).not.toContain('Zonal Office Hours')
    expect(openDetail('Municipal Wards & Jurisdiction').textContent).toContain('0 Wards')
  })

  it('shows all configured wards on request', () => {
    renderFooter()
    const dialog = openDetail('Municipal Wards & Jurisdiction')
    expect(dialog.textContent).toContain('Municipal Ward Directory')
    DEFAULT_MUNICIPAL_WARDS.forEach((ward) => expect(dialog.textContent).toContain(ward))
  })

  it('keeps deadlines in the citizen charter dialog', () => {
    renderFooter()
    expect(container.querySelector('table')).toBeNull()
    const dialog = openDetail('Citizen Charter & SLA')
    expect(dialog.textContent).toContain('Key Charter Commitments')
    const table = dialog.querySelector('table')
    for (const duration of ['24 Hours', '48 Hours', '7 Days']) {
      expect(table.textContent).toContain(duration)
    }
  })

  it('offers a single RTI action opening the guidelines', () => {
    renderFooter()
    expect(container.textContent.match(/Right to Information/g)).toHaveLength(1)
    const dialog = openDetail('Right to Information (RTI)')
    expect(dialog.textContent).toContain('Public Records & Transparency Guidelines')
  })

  describe('Responsive and Accessibility Checks', () => {
    it('applies responsive grid classes for desktop, tablet, and mobile', () => {
      renderFooter()
      const grid = container.querySelector('.grid')
      expect(grid.className).toContain('grid-cols-1')
      expect(grid.className).toContain('md:grid-cols-2')
      expect(grid.className).toContain('lg:grid-cols-4')
    })

    it('includes accessible labels on interactive buttons and dialog triggers', () => {
      renderFooter()
      const buttons = Array.from(container.querySelectorAll('button'))
      buttons.forEach((btn) => {
        const hasAria = btn.getAttribute('aria-label') || btn.textContent.trim()
        expect(Boolean(hasAria)).toBe(true)
      })
    })
  })
})

describe('BackToTop Component', () => {
  let container
  let root

  beforeEach(() => {
    localStorage.setItem('civic-connect-language', 'en')

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    window.scrollY = 0
    document.documentElement.scrollTop = 0
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('is visually hidden with opacity-0 when near the top of the page', () => {
    act(() => {
      root.render(
        <LanguageProvider>
          <BackToTop threshold={300} />
        </LanguageProvider>
      )
    })

    const button = container.querySelector('button[aria-label="Back to top"]')
    expect(button).not.toBeNull()
    expect(button.getAttribute('data-visible')).toBe('false')
    expect(button.getAttribute('aria-hidden')).toBe('true')
    expect(button.getAttribute('tabindex')).toBe('-1')
    expect(button.className).toContain('opacity-0')
    expect(button.className).toContain('pointer-events-none')
  })

  it('becomes visible when window scrolls past the threshold', () => {
    act(() => {
      root.render(
        <LanguageProvider>
          <BackToTop threshold={300} />
        </LanguageProvider>
      )
    })

    const button = container.querySelector('button[aria-label="Back to top"]')
    expect(button.getAttribute('data-visible')).toBe('false')

    window.scrollY = 450
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })

    expect(button.getAttribute('data-visible')).toBe('true')
    expect(button.getAttribute('aria-hidden')).toBe('false')
    expect(button.getAttribute('tabindex')).toBe('0')
    expect(button.className).toContain('opacity-100')
    expect(button.className).toContain('pointer-events-auto')
  })

  it('hides again when scrolling back up near the top', () => {
    act(() => {
      root.render(
        <LanguageProvider>
          <BackToTop threshold={300} />
        </LanguageProvider>
      )
    })

    const button = container.querySelector('button[aria-label="Back to top"]')

    window.scrollY = 500
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    expect(button.getAttribute('data-visible')).toBe('true')

    window.scrollY = 100
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    expect(button.getAttribute('data-visible')).toBe('false')
  })

  it('clicking button triggers window.scrollTo to top with smooth behavior', () => {
    const scrollToSpy = vi.fn()
    window.scrollTo = scrollToSpy

    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    act(() => {
      root.render(
        <LanguageProvider>
          <BackToTop threshold={100} />
        </LanguageProvider>
      )
    })

    window.scrollY = 250
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })

    const button = container.querySelector('button[aria-label="Back to top"]')
    act(() => {
      button.click()
    })

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('respects prefers-reduced-motion by using behavior: auto', () => {
    const scrollToSpy = vi.fn()
    window.scrollTo = scrollToSpy

    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    act(() => {
      root.render(
        <LanguageProvider>
          <BackToTop threshold={100} />
        </LanguageProvider>
      )
    })

    window.scrollY = 350
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })

    const button = container.querySelector('button[aria-label="Back to top"]')
    act(() => {
      button.click()
    })

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
  })

  it('removes scroll event listener on unmount without memory leaks', () => {
    const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener')

    act(() => {
      root.render(
        <LanguageProvider>
          <BackToTop threshold={200} />
        </LanguageProvider>
      )
    })

    act(() => {
      root.unmount()
    })

    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'scroll',
      expect.any(Function),
      { capture: true }
    )
  })

  it('has accessible title and label', () => {
    act(() => {
      root.render(
        <LanguageProvider>
          <BackToTop />
        </LanguageProvider>
      )
    })

    const button = container.querySelector('button')
    expect(button.getAttribute('aria-label')).toBe('Back to top')
    expect(button.getAttribute('title')).toBe('Back to top')
  })
})
