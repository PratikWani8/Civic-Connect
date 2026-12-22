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

const mockT = (key) => {
  if (key === 'openTicketsCount') {
    return '{count} open tickets'
  }
  return key
}

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: mockT }),
}))

import { DepartmentWorkloadMonitor } from './DepartmentWorkloadMonitor'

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

describe('DepartmentWorkloadMonitor', () => {
  it('renders empty state when no workload data is provided', () => {
    act(() => {
      root.render(<DepartmentWorkloadMonitor />)
    })

    expect(container.textContent).toContain('noAssignedOpenTickets')
    expect(container.querySelectorAll('[data-testid^="workload-"]')).toHaveLength(0)
  })

  it('renders empty state when workload prop is an empty array', () => {
    act(() => {
      root.render(<DepartmentWorkloadMonitor workload={[]} />)
    })

    expect(container.textContent).toContain('noAssignedOpenTickets')
    expect(container.querySelectorAll('[data-testid^="workload-"]')).toHaveLength(0)
  })

  it('renders loading state when loading is true', () => {
    act(() => {
      root.render(<DepartmentWorkloadMonitor loading />)
    })

    expect(container.textContent).toContain('loadingDepartmentWorkload')
  })

  it('renders department names, counts, and over-capacity indicator', () => {
    const workload = [
      { department: 'Roads', count: 12, isOverCapacity: true },
      { department: 'Water', count: 3, isOverCapacity: false },
    ]

    act(() => {
      root.render(<DepartmentWorkloadMonitor workload={workload} threshold={10} />)
    })

    const roadsRow = container.querySelector('[data-testid="workload-Roads"]')
    const waterRow = container.querySelector('[data-testid="workload-Water"]')

    expect(roadsRow).not.toBeNull()
    expect(waterRow).not.toBeNull()
    expect(roadsRow.textContent).toContain('departmentRoads')
    expect(roadsRow.textContent).toContain('12 open tickets')
    expect(roadsRow.textContent).toContain('Over capacity (10)')

    expect(waterRow.textContent).toContain('departmentWater')
    expect(waterRow.textContent).toContain('3 open tickets')
    expect(waterRow.textContent).not.toContain('Over capacity')
  })

  it('handles zero-count and minimal department entries without NaN or undefined', () => {
    const workload = [
      { department: 'Sanitation', count: 0 },
    ]

    act(() => {
      root.render(<DepartmentWorkloadMonitor workload={workload} />)
    })

    const row = container.querySelector('[data-testid="workload-Sanitation"]')
    expect(row).not.toBeNull()
    expect(row.textContent).toContain('departmentSanitation')
    expect(row.textContent).toContain('0 open tickets')
    expect(row.textContent).toContain('Score: 0')
    expect(row.textContent).not.toContain('NaN')
    expect(row.textContent).not.toContain('undefined')
    expect(container.textContent).toContain('Capacity threshold:')
  })
})
