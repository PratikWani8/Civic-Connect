import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, initial: _initial, animate: _animate, transition: _transition, ...props }) => (
      <div {...props}>{children}</div>
    ),
  },
}))

import { NotFoundPage } from './NotFoundPage'

function renderNotFoundPage() {
  return render(
    <MemoryRouter>
      <NotFoundPage />
    </MemoryRouter>
  )
}

describe('NotFoundPage', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders the 404 heading as an accessible h1 element', () => {
    renderNotFoundPage()

    const heading = screen.getByRole('heading', { level: 1, name: '404' })
    expect(heading).toBeTruthy()
    expect(heading.textContent).toBe('404')
  })

  it('displays the descriptive not-found message', () => {
    renderNotFoundPage()

    const message = screen.getByText('Page not found')
    expect(message).toBeTruthy()
  })

  it('renders a return-home link pointing to /', () => {
    renderNotFoundPage()

    const homeLink = screen.getByRole('link', { name: 'Go Home' })
    expect(homeLink).toBeTruthy()
    expect(homeLink.getAttribute('href')).toBe('/')
    expect(screen.getByRole('button', { name: 'Go Home' })).toBeTruthy()
  })
})
