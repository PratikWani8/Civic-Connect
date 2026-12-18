// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { OfficerDashboardPage } from './OfficerDashboardPage'

const mockUser = { uid: 'officer-1', role: 'officer', name: 'Inspector Rajesh' }

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser }),
}))

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k) => k, language: 'en' }),
}))

vi.mock('@/components/chat/ResolutionChatDrawer', () => ({
  ResolutionChatDrawer: ({ isOpen }) =>
    isOpen ? <div data-testid="officer-chat-drawer">Chat Open</div> : null,
}))

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

describe('OfficerDashboardPage (Issue #318)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders only complaints assigned to the authenticated officer', () => {
    const complaints = [
      {
        id: 'iss-1',
        complaintId: 'CMP-2026-0101',
        title: 'Broken Water Main',
        description: 'Leak on 4th Cross',
        status: 'In Progress',
        wardName: 'Ward 12',
        assignedOfficerUid: 'officer-1',
      },
      {
        id: 'iss-2',
        complaintId: 'CMP-2026-0102',
        title: 'Other Officer Ticket',
        description: 'Should not appear',
        status: 'In Progress',
        wardName: 'Ward 08',
        assignedOfficerUid: 'officer-2',
      },
      {
        id: 'iss-3',
        complaintId: 'CMP-2026-0103',
        title: 'Unassigned Ticket',
        description: 'Should not appear',
        status: 'Pending',
        wardName: 'Ward 03',
      },
    ]

    render(<OfficerDashboardPage complaintsOverride={complaints} />)

    expect(screen.getByText('Field Officer Workspace')).toBeTruthy()
    expect(screen.getAllByText('Broken Water Main').length).toBeGreaterThan(0)
    expect(screen.queryByText('Other Officer Ticket')).toBeNull()
    expect(screen.queryByText('Unassigned Ticket')).toBeNull()
    // Admin-only controls must not be present
    expect(screen.queryByText(/Evidence Retention Hold/i)).toBeNull()
    expect(screen.queryByText(/Admin Settings/i)).toBeNull()
  })

  it('submits resolution proof and notes for an assigned In Progress complaint', async () => {
    const uploadMock = vi.fn().mockResolvedValue({
      downloadUrl: 'https://storage.test/proof.jpg',
      path: 'complaint-resolution-proof/iss-1/proof.jpg',
      filename: 'proof.jpg',
      contentType: 'image/jpeg',
      size: 1024,
    })
    const submitMock = vi.fn().mockResolvedValue({ success: true })

    const complaints = [
      {
        id: 'iss-1',
        complaintId: 'CMP-2026-0101',
        title: 'Broken Water Main',
        description: 'Leak on 4th Cross',
        status: 'In Progress',
        wardName: 'Ward 12',
        assignedOfficerUid: 'officer-1',
      },
    ]

    render(
      <OfficerDashboardPage
        complaintsOverride={complaints}
        onUploadProof={uploadMock}
        onSubmitResolution={submitMock}
      />
    )

    const notesInput = screen.getByLabelText(/Field Work Notes/i)
    fireEvent.change(notesInput, { target: { value: 'Replaced damaged valve and sealed joint.' } })

    const fileInput = screen.getByLabelText(/After-Completion Photo/i)
    const file = new File(['img'], 'proof.jpg', { type: 'image/jpeg' })
    fireEvent.change(fileInput, { target: { files: [file] } })

    const submitBtn = screen.getByRole('button', { name: /Submit for Citizen Verification/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(uploadMock).toHaveBeenCalledWith(file, 'iss-1')
      expect(submitMock).toHaveBeenCalledWith(
        'iss-1',
        {
          resolutionNotes: 'Replaced damaged valve and sealed joint.',
          resolutionProof: expect.objectContaining({
            path: 'complaint-resolution-proof/iss-1/proof.jpg',
          }),
        },
        mockUser
      )
    })
  })
})
