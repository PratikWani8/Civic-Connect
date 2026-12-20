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

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }) => <>{children}</>,
  motion: {
    div: ({ children, ...props }) => <div {...props}>{children}</div>,
  },
}))

vi.mock('./Sidebar', () => ({
  Sidebar: ({ mobile }) => (
    <nav data-testid="sidebar" data-mobile={String(Boolean(mobile))}>
      <a href="/citizen">Dashboard</a>
    </nav>
  ),
}))

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'en',
    setLanguage: vi.fn(),
  }),
}))

import { MobileSidebar } from './MobileSidebar'

let container
let root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  vi.restoreAllMocks()
})

describe('MobileSidebar', () => {
  it('renders dialog and navigation when open, and nothing when closed', () => {
    const onClose = vi.fn()

    act(() => {
      root.render(<MobileSidebar open={false} onClose={onClose} />)
    })
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    act(() => {
      root.render(<MobileSidebar open onClose={onClose} />)
    })
    expect(container.querySelector('[role="dialog"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="sidebar"]')).not.toBeNull()
  })

  it('invokes onClose when clicking the backdrop', () => {
    const onClose = vi.fn()

    act(() => {
      root.render(<MobileSidebar open onClose={onClose} />)
    })

    const backdrop = container.querySelector('[aria-hidden="true"]')
    expect(backdrop).not.toBeNull()

    act(() => {
      backdrop.click()
    })

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('invokes onClose when clicking the close button', () => {
    const onClose = vi.fn()

    act(() => {
      root.render(<MobileSidebar open onClose={onClose} />)
    })

    const closeButton = container.querySelector('button[aria-label="Close navigation menu"]')
    expect(closeButton).not.toBeNull()

    act(() => {
      closeButton.click()
    })

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('invokes onClose when Escape is pressed while open', () => {
    const onClose = vi.fn()

    act(() => {
      root.render(<MobileSidebar open onClose={onClose} />)
    })

    const dialog = container.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()

    act(() => {
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
    })

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
