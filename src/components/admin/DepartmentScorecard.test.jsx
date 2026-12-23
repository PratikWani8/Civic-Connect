import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { DepartmentScorecard } from './DepartmentScorecard'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const HOUR_MS = 3600000
const NOW_MS = new Date('2026-06-10T12:00:00Z').getTime()

let container
let root

beforeEach(() => {
  localStorage.setItem('civic-connect-language', 'en')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
})

function renderScorecard(props = {}) {
  return act(async () => {
    root.render(
      <LanguageProvider>
        <DepartmentScorecard nowMs={NOW_MS} {...props} />
      </LanguageProvider>
    )
  })
}

describe('DepartmentScorecard', () => {
  it('renders empty state metrics safely without NaN', async () => {
    await renderScorecard({ complaints: [] })

    const card = container.querySelector('[data-testid="department-scorecard"]')
    expect(card).not.toBeNull()
    expect(card.textContent).not.toContain('NaN')
    expect(
      container.querySelector('[data-testid="scorecard-overall-compliance"]').textContent
    ).toContain('—')
    expect(
      container.querySelector('[data-testid="scorecard-overall-backlog"]').textContent
    ).toContain('0')
  })

  it('displays color-coded status indicators and metrics per department', async () => {
    const complaints = [
      {
        id: 'r1',
        department: 'Roads',
        status: 'Resolved',
        createdAt: NOW_MS - 20 * HOUR_MS,
        resolvedAt: NOW_MS - 8 * HOUR_MS, // 12h <= 168h -> On Track
      },
      {
        id: 'e1',
        department: 'Electricity',
        status: 'Pending',
        createdAt: NOW_MS - 48 * HOUR_MS, // > 24h -> Critical
      },
    ]

    await renderScorecard({ complaints })

    expect(
      container.querySelector('[data-testid="scorecard-status-Roads"]').textContent
    ).toBe('On Track')
    expect(
      container.querySelector('[data-testid="scorecard-status-Electricity"]').textContent
    ).toBe('Critical')
    expect(
      container.querySelector('[data-testid="scorecard-status-Water"]').textContent
    ).toBe('No Data')
  })

  it('calls onSelectDepartment when filtering by a department', async () => {
    const onSelectDepartment = vi.fn()
    await renderScorecard({
      complaints: [
        {
          id: 'r1',
          department: 'Roads',
          status: 'Pending',
          createdAt: NOW_MS - 2 * HOUR_MS,
        },
      ],
      onSelectDepartment,
    })

    const roadsCard = container.querySelector(
      '[data-testid="department-scorecard-item-Roads"]'
    )
    const filterBtn = roadsCard.querySelector('button')
    await act(async () => {
      filterBtn.click()
    })

    expect(onSelectDepartment).toHaveBeenCalledWith('Roads')
  })
})
