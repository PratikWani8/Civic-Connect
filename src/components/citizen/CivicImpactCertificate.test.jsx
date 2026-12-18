import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { CivicImpactCertificate } from './CivicImpactCertificate'

vi.mock('@/components/common/DepartmentCrest', () => ({
  DepartmentCrest: () => <div data-testid="department-crest" />,
}))

const mockProps = {
  userName: 'Sara Connor',
  stats: { totalResolved: 12 },
  score: { allTimeScore: 450 },
  rank: 3,
  badges: [
    { id: 'first_report', title: 'First Report', unlocked: true },
    { id: 'active_scout', title: 'Active Scout', unlocked: false },
    { id: 'top_endorser', title: 'Top Endorser', unlocked: true },
  ],
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('CivicImpactCertificate', () => {
  it('renders citizen identity and impact data', () => {
    render(<CivicImpactCertificate {...mockProps} />)
    expect(screen.getByText('Sara Connor')).toBeTruthy()
    expect(screen.getByText('12')).toBeTruthy()
    expect(screen.getByText('#3')).toBeTruthy()
    expect(screen.getByText('450')).toBeTruthy()
    expect(screen.getByTestId('department-crest')).toBeTruthy()
  })

  it('shows unlocked badges only', () => {
    render(<CivicImpactCertificate {...mockProps} />)
    expect(screen.getByText('First Report')).toBeTruthy()
    expect(screen.getByText('Top Endorser')).toBeTruthy()
    expect(screen.queryByText('Active Scout')).toBeNull()
    expect(screen.getByText('Unlocked Achievements (2)')).toBeTruthy()
  })

  it('triggers the browser print dialog', () => {
    const printMock = vi.fn()
    Object.defineProperty(window, 'print', {
      configurable: true,
      value: printMock,
    })

    render(<CivicImpactCertificate {...mockProps} />)
    fireEvent.click(screen.getByRole('button', {
      name: 'Download or print impact certificate',
    }))
    expect(printMock).toHaveBeenCalledTimes(1)
  })

  it('handles missing rank and empty badges', () => {
    render(
      <CivicImpactCertificate
        userName="New Citizen"
        stats={{ totalResolved: 0 }}
        score={{ allTimeScore: 0 }}
        badges={[]}
      />
    )
    expect(screen.getByText('New Citizen')).toBeTruthy()
    expect(screen.getByText('Not ranked yet')).toBeTruthy()
    expect(screen.getByText('No achievements unlocked yet. Keep contributing!')).toBeTruthy()
  })
})
