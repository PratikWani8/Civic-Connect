// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ComplaintDetailsPage } from './ComplaintDetailsPage'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  onSnapshotCallbacks: new Map(),
  resolveId: vi.fn(async (id) => id),
}))

vi.mock('react-router-dom', () => ({
  useParams: () => ({ id: 'complaint-1' }),
  useNavigate: () => mocks.navigate,
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'citizen-1' } }),
}))

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

vi.mock('@/firebase/services', () => ({ db: {} }))

vi.mock('@/firebase/complaintReferences', () => ({
  resolveCitizenComplaintDocumentId: mocks.resolveId,
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, col, id) => ({ _type: 'doc', col, id })),
  collection: vi.fn((_db, col, id, sub) => ({ _type: 'collection', col, id, sub })),
  getDoc: vi.fn(async () => ({ exists: () => false })),
  onSnapshot: vi.fn((ref, onNext) => {
    const key = ref._type === 'doc' ? 'doc' : 'events'
    mocks.onSnapshotCallbacks.set(key, onNext)
    if (key === 'events') {
      onNext({ docs: [] })
    }
    return vi.fn()
  }),
  serverTimestamp: () => ({ _type: 'serverTimestamp' }),
}))

vi.mock('@/firebase/complaintId', () => ({
  getDisplayId: (c) => c?.complaintId || c?.id || 'CMP-2026-0001',
}))

vi.mock('@/firebase/complaintEvents', () => ({
  sortEvents: (evts) => evts,
  formatEventDate: () => '2026-01-01',
}))

vi.mock('@/firebase/complaintLifecycle', () => ({
  commitComplaintTransition: vi.fn(),
  acceptComplaintResolution: vi.fn(),
  disputeComplaintResolution: vi.fn(),
  DISPUTE_REASONS: [],
}))

vi.mock('@/firebase/storage', () => ({
  uploadDisputePhoto: vi.fn(),
  uploadDisputeAudio: vi.fn(),
  deleteComplaintEvidence: vi.fn(),
}))

vi.mock('@/components/citizen/ResolutionFeedback', () => ({
  ResolutionFeedback: () => null,
}))
vi.mock('@/components/citizen/VoiceRecorder', () => ({
  default: () => null,
}))
vi.mock('@/components/citizen/MilestoneCelebrationBanner', () => ({
  MilestoneCelebrationBanner: () => null,
}))
vi.mock('@/components/citizen/PrintableGrievanceReceipt', () => ({
  PrintableGrievanceReceipt: () => null,
}))
vi.mock('@/components/chat/ResolutionChatDrawer', () => ({
  ResolutionChatDrawer: () => null,
}))
vi.mock('@/components/common/ComplaintLocationMap', () => ({
  ComplaintLocationMap: () => <div data-testid="mock-map" />,
}))
vi.mock('@/components/citizen/ComplaintAudioPlayer', () => ({
  default: () => null,
}))
vi.mock('@/components/citizen/ResolutionProofSlider', () => ({
  default: () => null,
  getResolutionPhoto: () => null,
}))
vi.mock('@/components/common/EvidenceTombstone', () => ({
  default: () => null,
}))
vi.mock('@/components/common/SafeMarkdown', () => ({
  SafeMarkdown: ({ content }) => <div>{content}</div>,
}))
vi.mock('@/components/common/SlaBadge', () => ({
  SlaBadge: () => null,
  SlaCountdown: () => null,
}))
vi.mock('@/components/common/DepartmentCrest', () => ({
  DepartmentCrest: () => null,
  CategoryAvatar: () => null,
}))
vi.mock('@/utils/sla', () => ({
  getSlaTargetDate: () => null,
}))

let container
let root

async function renderPage() {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<ComplaintDetailsPage />)
  })
}

function emitComplaint(overrides = {}) {
  const cb = mocks.onSnapshotCallbacks.get('doc')
  expect(cb).toBeTypeOf('function')
  cb({
    exists: () => true,
    id: 'complaint-1',
    data: () => ({
      complaintId: 'CMP-2026-0001',
      title: 'Broken Streetlight',
      description: 'Streetlight not working near park',
      category: 'Streetlight Issues',
      address: 'Park Avenue',
      status: 'Pending',
      reportedBy: 'citizen-1',
      createdAt: { toDate: () => new Date('2026-01-01T10:00:00Z') },
      ...overrides,
    }),
  })
}

describe('ComplaintDetailsPage Accessibility & Live Announcements (Issue #546)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.onSnapshotCallbacks.clear()
  })

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root.unmount()
      })
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container)
    }
  })

  it('does not render misleading status announcements while loading', async () => {
    await renderPage()
    expect(container.querySelector('[data-testid="complaint-status-announcement"]')).toBeNull()
  })

  it('marks only the active status step with aria-current="step" and announces status politely', async () => {
    await renderPage()
    await act(async () => {
      emitComplaint({ status: 'In Progress' })
    })

    const stepper = container.querySelector('section[aria-label="Complaint progress"]')
    expect(stepper).not.toBeNull()

    const stepButtons = Array.from(stepper.querySelectorAll('button[aria-controls^="complaint-step-tooltip-"]'))
    expect(stepButtons).toHaveLength(4)

    const currentSteps = stepButtons.filter((btn) => btn.getAttribute('aria-current') === 'step')
    expect(currentSteps).toHaveLength(1)
    expect(currentSteps[0].getAttribute('aria-controls')).toBe('complaint-step-tooltip-in-progress')

    const liveRegion = container.querySelector('[data-testid="complaint-status-announcement"]')
    expect(liveRegion).not.toBeNull()
    expect(liveRegion.getAttribute('aria-live')).toBe('polite')
    expect(liveRegion.textContent).toContain('Complaint status: In Progress.')
  })

  it('updates aria-current="step" and live-region announcement when complaint status changes', async () => {
    await renderPage()
    await act(async () => {
      emitComplaint({ status: 'Pending' })
    })

    let currentStep = container.querySelector('button[aria-current="step"]')
    expect(currentStep?.getAttribute('aria-controls')).toBe('complaint-step-tooltip-submitted')
    expect(container.querySelector('[data-testid="complaint-status-announcement"]')?.textContent).toContain(
      'Complaint status: Pending.'
    )

    await act(async () => {
      emitComplaint({ status: 'Resolved' })
    })

    currentStep = container.querySelector('button[aria-current="step"]')
    expect(currentStep?.getAttribute('aria-controls')).toBe('complaint-step-tooltip-resolved')
    expect(container.querySelector('[data-testid="complaint-status-announcement"]')?.textContent).toContain(
      'Complaint status: Resolved.'
    )
  })

  it('falls back to the first step without falsifying progress for unknown status', async () => {
    await renderPage()
    await act(async () => {
      emitComplaint({ status: 'Unknown Status' })
    })

    const currentSteps = container.querySelectorAll('button[aria-current="step"]')
    expect(currentSteps).toHaveLength(1)
    expect(currentSteps[0].getAttribute('aria-controls')).toBe('complaint-step-tooltip-submitted')
  })

  it('keeps live region stable when unrelated complaint fields update', async () => {
    await renderPage()
    await act(async () => {
      emitComplaint({ status: 'In Progress', title: 'Initial Title' })
    })

    const liveRegionBefore = container.querySelector('[data-testid="complaint-status-announcement"]')
    const textBefore = liveRegionBefore?.textContent

    await act(async () => {
      emitComplaint({ status: 'In Progress', title: 'Updated Title' })
    })

    const liveRegionAfter = container.querySelector('[data-testid="complaint-status-announcement"]')
    expect(liveRegionAfter).toBe(liveRegionBefore)
    expect(liveRegionAfter?.textContent).toBe(textBefore)
  })
})
