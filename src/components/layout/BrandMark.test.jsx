import { act } from 'react'
import { createRoot } from 'react-dom/client'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mockNavigate = vi.fn()

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}))

import BrandMark from './BrandMark'

let container
let root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  mockNavigate.mockReset()
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  vi.restoreAllMocks()
})

describe('BrandMark', () => {
  it('renders Civic-Connect brand title and service status indicator', () => {
    act(() => {
      root.render(<BrandMark />)
    })

    expect(container.textContent).toContain('Civic-Connect')
    const statusIndicator = container.querySelector('[role="img"]')
    expect(statusIndicator).not.toBeNull()
    expect(statusIndicator.getAttribute('aria-label')).toBe('Service online')
  })

  it('exposes accessible home link and navigates to / on click', () => {
    act(() => {
      root.render(<BrandMark />)
    })

    const link = container.querySelector('a')
    expect(link).not.toBeNull()
    expect(link.getAttribute('href')).toBe('/')
    expect(link.getAttribute('aria-label')).toBe('Civic-Connect home')

    act(() => {
      link.click()
    })

    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith('/')
  })
})
