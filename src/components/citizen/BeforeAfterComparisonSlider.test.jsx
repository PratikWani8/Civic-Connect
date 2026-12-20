import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => key,
  }),
}))

import { BeforeAfterComparisonSlider } from './BeforeAfterComparisonSlider'

const BEFORE_SRC = 'https://example.com/before.jpg'
const AFTER_SRC = 'https://example.com/after.jpg'

describe('BeforeAfterComparisonSlider', () => {
  afterEach(() => {
    cleanup()
  })

  describe('Before and after image rendering', () => {
    it('renders both before and after images with their respective sources and alt attributes', () => {
      render(
        <BeforeAfterComparisonSlider
          beforeImage={BEFORE_SRC}
          afterImage={AFTER_SRC}
          beforeAlt="Damaged road before repair"
          afterAlt="Repaired road after work"
        />
      )

      const beforeImg = screen.getByAltText('Damaged road before repair')
      const afterImg = screen.getByAltText('Repaired road after work')

      expect(beforeImg).toBeTruthy()
      expect(beforeImg.getAttribute('src')).toBe(BEFORE_SRC)

      expect(afterImg).toBeTruthy()
      expect(afterImg.getAttribute('src')).toBe(AFTER_SRC)
    })

    it('uses default translation keys for alt text when custom alt props are omitted', () => {
      render(
        <BeforeAfterComparisonSlider
          beforeImage={BEFORE_SRC}
          afterImage={AFTER_SRC}
        />
      )

      expect(screen.getByAltText('beforeImageAlt').getAttribute('src')).toBe(BEFORE_SRC)
      expect(screen.getByAltText('afterImageAlt').getAttribute('src')).toBe(AFTER_SRC)
    })
  })

  describe('Slider position updates', () => {
    it('renders the range control at initial position 50 and updates on change', () => {
      render(
        <BeforeAfterComparisonSlider
          beforeImage={BEFORE_SRC}
          afterImage={AFTER_SRC}
        />
      )

      const rangeInput = screen.getByRole('slider', {
        name: 'imageComparisonRangeLabel',
      })
      const handleSlider = screen.getByRole('slider', {
        name: 'beforeAfterSliderLabel',
      })

      expect(rangeInput.value).toBe('50')
      expect(handleSlider.getAttribute('aria-valuenow')).toBe('50')

      fireEvent.change(rangeInput, { target: { value: '75' } })

      expect(rangeInput.value).toBe('75')
      expect(handleSlider.getAttribute('aria-valuenow')).toBe('75')
    })

    it('updates slider position via keyboard navigation on the slider handle', () => {
      render(
        <BeforeAfterComparisonSlider
          beforeImage={BEFORE_SRC}
          afterImage={AFTER_SRC}
        />
      )

      const handleSlider = screen.getByRole('slider', {
        name: 'beforeAfterSliderLabel',
      })

      fireEvent.keyDown(handleSlider, { key: 'ArrowRight' })
      expect(handleSlider.getAttribute('aria-valuenow')).toBe('55')

      fireEvent.keyDown(handleSlider, { key: 'ArrowLeft' })
      expect(handleSlider.getAttribute('aria-valuenow')).toBe('50')

      fireEvent.keyDown(handleSlider, { key: 'Home' })
      expect(handleSlider.getAttribute('aria-valuenow')).toBe('0')

      fireEvent.keyDown(handleSlider, { key: 'End' })
      expect(handleSlider.getAttribute('aria-valuenow')).toBe('100')
    })
  })

  describe('Accessibility', () => {
    it('exposes accessible slider roles, names, and min/max/now attributes', () => {
      render(
        <BeforeAfterComparisonSlider
          beforeImage={BEFORE_SRC}
          afterImage={AFTER_SRC}
        />
      )

      const handleSlider = screen.getByRole('slider', {
        name: 'beforeAfterSliderLabel',
      })
      expect(handleSlider.getAttribute('aria-valuemin')).toBe('0')
      expect(handleSlider.getAttribute('aria-valuemax')).toBe('100')
      expect(handleSlider.getAttribute('aria-valuenow')).toBe('50')

      const rangeInput = screen.getByRole('slider', {
        name: 'imageComparisonRangeLabel',
      })
      expect(rangeInput.getAttribute('min')).toBe('0')
      expect(rangeInput.getAttribute('max')).toBe('100')
    })
  })

  describe('Missing and fallback props', () => {
    it('renders no-photos fallback when both beforeImage and afterImage are missing', () => {
      render(<BeforeAfterComparisonSlider />)

      expect(screen.getByTestId('no-photos-fallback')).toBeTruthy()
      expect(screen.getByText('onSiteResolutionVerified')).toBeTruthy()
      expect(screen.queryByTestId('before-after-slider')).toBeNull()
    })

    it('renders before-only fallback when only beforeImage is provided', () => {
      render(<BeforeAfterComparisonSlider beforeImage={BEFORE_SRC} />)

      expect(screen.getByTestId('before-only-fallback')).toBeTruthy()
      expect(screen.getByAltText('beforeImageAlt').getAttribute('src')).toBe(BEFORE_SRC)
      expect(screen.queryByTestId('before-after-slider')).toBeNull()
    })

    it('renders after-only fallback when only afterImage is provided', () => {
      render(<BeforeAfterComparisonSlider afterImage={AFTER_SRC} />)

      expect(screen.getByTestId('after-only-fallback')).toBeTruthy()
      expect(screen.getByAltText('afterImageAlt').getAttribute('src')).toBe(AFTER_SRC)
      expect(screen.queryByTestId('before-after-slider')).toBeNull()
    })
  })
})
