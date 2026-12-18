import { act } from 'react'
import { createRoot } from 'react-dom/client'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'
import { ComplaintCardSkeleton } from './ComplaintCardSkeleton'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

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
})

describe('ComplaintCardSkeleton', () => {
  it('renders without crashing with default skeleton structure', () => {
    act(() => {
      root.render(<ComplaintCardSkeleton />)
    })

    const status = container.querySelector('[role="status"]')
    expect(status).not.toBeNull()
    expect(status.querySelectorAll('.space-y-2').length).toBe(2)
    expect(status.querySelectorAll('[class*="w-"]').length).toBeGreaterThanOrEqual(6)
  })

  it('exposes accessible loading semantics', () => {
    act(() => {
      root.render(<ComplaintCardSkeleton />)
    })

    const status = container.querySelector('[role="status"]')
    expect(status).not.toBeNull()
    expect(status.getAttribute('aria-busy')).toBe('true')
    expect(status.getAttribute('aria-label')).toBe('Loading complaint')
    expect(status.getAttribute('aria-hidden')).toBeNull()
  })

  it('renders multiple skeleton cards when rendered in a list', () => {
    act(() => {
      root.render(
        <>
          <ComplaintCardSkeleton />
          <ComplaintCardSkeleton />
          <ComplaintCardSkeleton />
        </>,
      )
    })

    const statuses = container.querySelectorAll('[role="status"]')
    expect(statuses).toHaveLength(3)
    statuses.forEach((status) => {
      expect(status.getAttribute('aria-busy')).toBe('true')
      expect(status.getAttribute('aria-label')).toBe('Loading complaint')
    })
  })
})
