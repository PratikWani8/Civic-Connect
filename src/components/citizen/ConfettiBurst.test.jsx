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
import { ConfettiBurst } from './ConfettiBurst'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
let originalMatchMedia
let originalRequestAnimationFrame
let originalCancelAnimationFrame
let originalGetContext

function mockCanvasContext() {
  return {
    clearRect: vi.fn(),
    save: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    fillRect: vi.fn(),
    restore: vi.fn(),
    globalAlpha: 1,
    fillStyle: '',
  }
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  originalMatchMedia = window.matchMedia
  originalRequestAnimationFrame = globalThis.requestAnimationFrame
  originalCancelAnimationFrame = globalThis.cancelAnimationFrame
  originalGetContext = HTMLCanvasElement.prototype.getContext
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  window.matchMedia = originalMatchMedia
  globalThis.requestAnimationFrame = originalRequestAnimationFrame
  globalThis.cancelAnimationFrame = originalCancelAnimationFrame
  HTMLCanvasElement.prototype.getContext = originalGetContext
  vi.restoreAllMocks()
})

describe('ConfettiBurst', () => {
  it('triggers confetti animation when prefers-reduced-motion is false', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false })
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(mockCanvasContext())
    const rafSpy = vi.fn().mockReturnValue(42)
    globalThis.requestAnimationFrame = rafSpy

    act(() => {
      root.render(<ConfettiBurst active />)
    })

    expect(container.querySelector('[data-testid="confetti-canvas"]')).not.toBeNull()
    expect(rafSpy).toHaveBeenCalledTimes(1)
  })

  it('suppresses confetti animation when prefers-reduced-motion is true', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true })
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(mockCanvasContext())
    const rafSpy = vi.fn()
    globalThis.requestAnimationFrame = rafSpy
    const onComplete = vi.fn()

    act(() => {
      root.render(<ConfettiBurst active onComplete={onComplete} />)
    })

    expect(container.querySelector('[data-testid="confetti-canvas"]')).toBeNull()
    expect(rafSpy).not.toHaveBeenCalled()
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('cancels animation frame on unmount', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false })
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(mockCanvasContext())
    globalThis.requestAnimationFrame = vi.fn().mockReturnValue(99)
    const cancelSpy = vi.fn()
    globalThis.cancelAnimationFrame = cancelSpy

    act(() => {
      root.render(<ConfettiBurst active />)
    })

    act(() => {
      root.unmount()
    })

    expect(cancelSpy).toHaveBeenCalledWith(99)
  })

  it('handles unavailable window.matchMedia safely', () => {
    window.matchMedia = undefined
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(mockCanvasContext())
    const rafSpy = vi.fn().mockReturnValue(7)
    globalThis.requestAnimationFrame = rafSpy

    act(() => {
      root.render(<ConfettiBurst active />)
    })

    expect(container.querySelector('[data-testid="confetti-canvas"]')).not.toBeNull()
    expect(rafSpy).toHaveBeenCalledTimes(1)
  })
})
