import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PageHeader } from './PageHeader'

afterEach(() => {
  cleanup()
})

describe('PageHeader', () => {
  it('renders the title inside an h1 heading', () => {
    render(<PageHeader title="Citizen Dashboard" />)

    const heading = screen.getByRole('heading', { level: 1, name: 'Citizen Dashboard' })
    expect(heading).toBeTruthy()
    expect(heading.textContent).toBe('Citizen Dashboard')
  })

  it('renders description when provided and omits it when undefined or empty', () => {
    const { container, rerender } = render(
      <PageHeader title="Complaints" description="Track your submitted issues" />,
    )

    expect(screen.getByText('Track your submitted issues')).toBeTruthy()

    rerender(<PageHeader title="Complaints" />)
    expect(container.querySelector('p')).toBeNull()

    rerender(<PageHeader title="Complaints" description="" />)
    expect(container.querySelector('p')).toBeNull()
  })

  it('renders actions when provided and omits the actions slot when undefined', () => {
    const { container, rerender } = render(
      <PageHeader title="Complaints" actions={<button type="button">New Complaint</button>} />,
    )

    expect(screen.getByRole('button', { name: 'New Complaint' })).toBeTruthy()
    expect(container.firstChild.children).toHaveLength(2)

    rerender(<PageHeader title="Complaints" />)
    expect(screen.queryByRole('button', { name: 'New Complaint' })).toBeNull()
    expect(container.firstChild.children).toHaveLength(1)
  })

  it('merges custom className while preserving default layout classes', () => {
    const { container } = render(<PageHeader title="Settings" className="custom-header" />)

    const wrapper = container.firstChild
    expect(wrapper.className).toContain('custom-header')
    expect(wrapper.className).toContain('flex')
    expect(wrapper.className).toContain('mb-8')
  })

  it('renders title, description, actions, and custom className together', () => {
    const { container } = render(
      <PageHeader
        title="Reports"
        description="Monthly civic summary"
        actions={<button type="button">Export</button>}
        className="reports-header"
      />,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeTruthy()
    expect(screen.getByText('Monthly civic summary')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Export' })).toBeTruthy()
    expect(container.firstChild.className).toContain('reports-header')
    expect(container.firstChild.className).toContain('flex')
  })
})
