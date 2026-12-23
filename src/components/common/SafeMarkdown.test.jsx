import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as sanitizeUtils from '@/utils/sanitize'
import { SafeMarkdown } from './SafeMarkdown'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('SafeMarkdown', () => {
  it('renders nothing for empty, null, or undefined content', () => {
    const { container, rerender } = render(<SafeMarkdown content="" />)
    expect(container.firstChild).toBeNull()

    rerender(<SafeMarkdown content={null} />)
    expect(container.firstChild).toBeNull()

    rerender(<SafeMarkdown content={undefined} />)
    expect(container.firstChild).toBeNull()
  })

  it('calls renderMarkdownToSafeHtml and renders sanitized HTML', () => {
    const spy = vi.spyOn(sanitizeUtils, 'renderMarkdownToSafeHtml')
    const rawContent = '**Important** update'

    const { container } = render(<SafeMarkdown content={rawContent} />)

    expect(spy).toHaveBeenCalledWith(rawContent)
    expect(container.querySelector('strong')?.textContent).toBe('Important')
  })

  it('strips unsafe HTML using the real sanitizer', () => {
    const unsafeInput = 'Hello <script>alert(1)</script><strong>world</strong>'

    const { container } = render(<SafeMarkdown content={unsafeInput} />)

    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('strong')?.textContent).toBe('world')
    expect(container.textContent).toContain('Hello')
  })

  it('renders a div by default', () => {
    render(<SafeMarkdown content="Default element" data-testid="safe-md" />)

    const element = screen.getByTestId('safe-md')
    expect(element.tagName).toBe('DIV')
    expect(element.textContent).toContain('Default element')
  })

  it('renders custom element tags via the as prop', () => {
    const { rerender } = render(
      <SafeMarkdown content="Inline text" as="span" data-testid="custom-el" />,
    )

    expect(screen.getByTestId('custom-el').tagName).toBe('SPAN')

    rerender(<SafeMarkdown content="Section text" as="section" data-testid="custom-el" />)
    expect(screen.getByTestId('custom-el').tagName).toBe('SECTION')
  })

  it('forwards className to the rendered element', () => {
    render(<SafeMarkdown content="Styled content" className="prose custom-class" data-testid="styled-md" />)

    const element = screen.getByTestId('styled-md')
    expect(element.className).toContain('prose')
    expect(element.className).toContain('custom-class')
  })

  it('forwards additional DOM attributes', () => {
    render(
      <SafeMarkdown
        content="Accessible content"
        data-testid="safe-markdown"
        aria-label="Markdown content"
      />,
    )

    const element = screen.getByTestId('safe-markdown')
    expect(element.getAttribute('aria-label')).toBe('Markdown content')
  })

  it('supports combined content, as, className, and DOM attributes', () => {
    render(
      <SafeMarkdown
        content="*Combined* props"
        as="section"
        className="combined-class"
        data-testid="combined-md"
        id="markdown-section"
      />,
    )

    const element = screen.getByTestId('combined-md')
    expect(element.tagName).toBe('SECTION')
    expect(element.className).toContain('combined-class')
    expect(element.getAttribute('id')).toBe('markdown-section')
    expect(element.querySelector('em')?.textContent).toBe('Combined')
  })
})
