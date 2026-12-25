
import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  MapPin,
  CalendarDays,
  FileText,
  ClipboardCheck,
  AlertTriangle,
  Camera,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  GitMerge,
  Printer,
  Check,
  ChevronDown,
  CircleCheck,
  Clock,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Upload,
  MessageSquare,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { speakResolutionUpdate, stopSpeechSynthesis } from '@/utils/voiceTranslation'
import { doc, getDoc, collection, onSnapshot, serverTimestamp } from 'firebase/firestore'
import { resolveCitizenComplaintDocumentId } from '@/firebase/complaintReferences'
import { db } from '@/firebase/services'
import { toggleUpvote, getUpvoteState } from '@/firebase/endorseComplaint'
import { getDisplayId } from '@/firebase/complaintId'
import { sortEvents, formatEventDate } from '@/firebase/complaintEvents'
import {
  commitComplaintTransition,
  acceptComplaintResolution,
  disputeComplaintResolution,
  DISPUTE_REASONS,
} from '@/firebase/complaintLifecycle'
import { uploadDisputePhoto, uploadDisputeAudio, deleteComplaintEvidence } from '@/firebase/storage'
import { ResolutionFeedbackWidget } from '@/components/citizen/ResolutionFeedbackWidget'
import VoiceRecorder from '@/components/citizen/VoiceRecorder'
import { MilestoneCelebrationBanner } from '@/components/citizen/MilestoneCelebrationBanner'
import { PrintableGrievanceReceipt } from '@/components/citizen/PrintableGrievanceReceipt'
import { ResolutionChatDrawer } from '@/components/chat/ResolutionChatDrawer'
import { ComplaintLocationMap } from '@/components/common/ComplaintLocationMap'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { SlaBadge, SlaCountdown } from '@/components/common/SlaBadge'
import { SupportUpvoteButton } from '@/components/common/ComplaintTicket'
import { DepartmentCrest, CategoryAvatar } from '@/components/common/DepartmentCrest'
import { getSlaTargetDate } from '@/utils/sla'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import toast from 'react-hot-toast'
import ComplaintAudioPlayer from '@/components/citizen/ComplaintAudioPlayer'
import ResolutionProofSlider, { getResolutionPhoto } from '@/components/citizen/ResolutionProofSlider'
import EvidenceTombstone from '@/components/common/EvidenceTombstone'
import { SafeMarkdown } from '@/components/common/SafeMarkdown'
import { sanitizeMarkdown } from '@/utils/sanitize'

const statusVariant = {
  Resolved: 'success',
  'In Progress': 'warning',
  Pending: 'destructive',
  Rejected: 'secondary',
  Reopened: 'warning',
  'Pending Verification': 'warning',
  Disputed: 'destructive',
  'Merged - Duplicate': 'secondary',
}

const REOPEN_WINDOW_MS = 48 * 60 * 60 * 1000 // 48-hour dispute resolution & reopen window

function getDisputeHoursRemaining(resolvedAt) {
  if (!resolvedAt) return 0
  const elapsed = Date.now() - resolvedAt.getTime()
  const remaining = REOPEN_WINDOW_MS - elapsed
  return Math.max(0, Math.ceil(remaining / (60 * 60 * 1000)))
}

const STEPS = [
  {
    id: 'submitted',
    title: 'Submitted',
    description:
      'Your complaint has been successfully submitted and registered in the system.',
  },
  {
    id: 'in-progress',
    title: 'In Progress',
    description:
      'Your complaint has been assigned to the concerned department and work is underway.',
  },
  {
    id: 'pending-verification',
    title: 'Under Verification',
    description:
      'Officer has completed the work and submitted resolution proof for your review.',
  },
  {
    id: 'resolved',
    title: 'Resolved',
    description:
      'The resolution has been verified and your complaint is successfully resolved.',
  },
]

function getActiveStep(status) {
  switch (status) {
    case 'Resolved':
      return 3
    case 'Pending Verification':
    case 'Disputed':
      return 2
    case 'In Progress':
    case 'Reopened':
      return 1
    case 'Pending':
    case 'Rejected':
    default:
      return 0
  }
}

function ComplaintStatusStepper({ status }) {
  const [expandedStep, setExpandedStep] = useState(null)
  const shouldReduceMotion = useReducedMotion()

  const activeStep = getActiveStep(status)
  const isRejected = status === 'Rejected'
  const isReopened = status === 'Reopened'

  const transition = shouldReduceMotion
    ? { duration: 0 }
    : {
        type: 'spring',
        stiffness: 75,
        damping: 18,
        mass: 0.8,
      }

  const toggleStep = (stepId) => {
    setExpandedStep((current) => (current === stepId ? null : stepId))
  }

  return (
    <section
      aria-label="Complaint progress"
      className="mb-6 rounded-xl border border-gray-200 bg-gradient-to-br from-white via-white to-gray-50/80 p-4 shadow-sm dark:border-gray-800 dark:from-gray-900 dark:via-gray-900 dark:to-gray-900/70 sm:p-6"
    >
      <div
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="complaint-status-announcement"
      >
        {status ? `Complaint status: ${status}. ${STEPS[activeStep].description}` : ''}
      </div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">
            Track your complaint
          </h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Follow the progress of your submitted complaint
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
            isRejected
              ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
              : 'bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isRejected ? 'bg-red-500' : 'bg-primary-500'
            }`}
          />
          {isRejected ? 'Rejected' : isReopened ? 'Reopened' : status}
        </span>
      </div>

      <div className="relative px-1">
        <div
          className="absolute left-[16.66%] right-[16.66%] top-6 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
          aria-hidden="true"
        >
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-primary-500 to-primary-600"
            initial={false}
            animate={{
              width: `${(activeStep / (STEPS.length - 1)) * 100}%`,
            }}
            transition={transition}
            style={{ maxWidth: '100%' }}
          />
        </div>

        <div className="relative grid grid-cols-4">
          {STEPS.map((step, index) => {
            const completed = index < activeStep
            const active = index === activeStep
            const isExpanded = expandedStep === step.id

            return (
              <div
                key={step.id}
                className="flex min-w-0 flex-col items-center text-center"
              >
                <button
                  type="button"
                  onClick={() => toggleStep(step.id)}
                  aria-current={active ? 'step' : undefined}
                  aria-expanded={isExpanded}
                  aria-controls={`complaint-step-tooltip-${step.id}`}
                  aria-label={`${step.title}. ${
                    completed
                      ? 'Completed.'
                      : active
                        ? 'Current status.'
                        : 'Upcoming.'
                  } Show details`}
                  className="group relative z-10 flex flex-col items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-4 dark:focus-visible:ring-offset-gray-900"
                >
                  {active && !shouldReduceMotion && (
                    <>
                      <motion.span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-primary-500/20 motion-reduce:hidden"
                        animate={{
                          scale: [1, 1.65, 1.9],
                          opacity: [0.45, 0.15, 0],
                        }}
                        transition={{
                          duration: 2.2,
                          repeat: Infinity,
                          ease: 'easeOut',
                        }}
                      />
                      <motion.span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-primary-500/15 motion-reduce:hidden"
                        animate={{
                          scale: [1, 1.35, 1.6],
                          opacity: [0.35, 0.1, 0],
                        }}
                        transition={{
                          duration: 2.2,
                          repeat: Infinity,
                          ease: 'easeOut',
                          delay: 0.55,
                        }}
                      />
                    </>
                  )}

                  <motion.span
                    initial={false}
                    animate={{
                      scale: active ? 1.08 : 1,
                      boxShadow:
                        active && !shouldReduceMotion
                          ? '0 0 0 5px rgba(37, 99, 235, 0.12), 0 5px 18px rgba(37, 99, 235, 0.18)'
                          : '0 0 0 0px rgba(37, 99, 235, 0)',
                    }}
                    transition={transition}
                    className={`relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-solid ${
                      completed
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : active
                          ? 'border-primary-600 bg-primary-600 text-white'
                          : 'border-gray-300 bg-gray-100 text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-400'
                    }`}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {completed ? (
                        <motion.span
                          key="check"
                          initial={
                            shouldReduceMotion
                              ? false
                              : { scale: 0, rotate: -35, opacity: 0 }
                          }
                          animate={{ scale: 1, rotate: 0, opacity: 1 }}
                          exit={
                            shouldReduceMotion
                              ? undefined
                              : { scale: 0, opacity: 0 }
                          }
                          transition={transition}
                          className="flex items-center justify-center"
                        >
                          <Check className="h-5 w-5 stroke-[3]" />
                        </motion.span>
                      ) : (
                        <motion.span
                          key={active ? 'active' : 'upcoming'}
                          initial={
                            shouldReduceMotion
                              ? false
                              : { scale: 0.5, opacity: 0 }
                          }
                          animate={{ scale: 1, opacity: 1 }}
                          exit={
                            shouldReduceMotion
                              ? undefined
                              : { scale: 0.5, opacity: 0 }
                          }
                          transition={transition}
                          className="text-sm font-bold"
                        >
                          {index + 1}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.span>

                  <motion.span
                    animate={{
                      opacity: 1,
                      scale: active ? 1.04 : 1,
                    }}
                    transition={transition}
                    className={`mt-3 text-xs sm:text-sm ${
                      active || completed
                        ? 'font-bold text-gray-900 dark:text-white'
                        : 'font-semibold text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {step.title}
                  </motion.span>

                  <span className="mt-1 text-[10px] font-medium text-gray-400 dark:text-gray-500 sm:text-xs">
                    {completed
                      ? 'Completed'
                      : active
                        ? 'Current step'
                        : 'Upcoming'}
                  </span>
                </button>

                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      id={`complaint-step-tooltip-${step.id}`}
                      role="tooltip"
                      initial={
                        shouldReduceMotion
                          ? false
                          : { opacity: 0, y: 8, scale: 0.96 }
                      }
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={
                        shouldReduceMotion
                          ? undefined
                          : { opacity: 0, y: 6, scale: 0.97 }
                      }
                      transition={transition}
                      className="mt-3 w-full max-w-[180px] rounded-lg border border-gray-200 bg-white p-3 text-left shadow-lg dark:border-gray-700 dark:bg-gray-800"
                    >
                      <div className="mb-1 flex items-center gap-1.5">
                        {completed ? (
                          <CircleCheck className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-primary-500" />
                        )}
                        <p className="text-xs font-semibold text-gray-900 dark:text-white">
                          {step.title}
                        </p>
                      </div>
                      <p className="text-[11px] leading-relaxed text-gray-600 dark:text-gray-300">
                        {step.description}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-6 flex items-start gap-3 rounded-lg border border-primary-100 bg-primary-50/70 p-3 dark:border-primary-900/50 dark:bg-primary-950/25">
        <div className="mt-0.5 shrink-0 rounded-full bg-primary-100 p-1.5 dark:bg-primary-900/60">
          <CircleCheck className="h-4 w-4 text-primary-600 dark:text-primary-400" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-primary-900 dark:text-primary-200">
            {isRejected
              ? 'Complaint rejected'
              : isReopened
                ? 'Complaint reopened'
                : `${STEPS[activeStep].title} status`}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-primary-800/80 dark:text-primary-300/80">
            {isRejected
              ? 'This complaint was rejected. Please review the rejection reason shown in the complaint details.'
              : isReopened
                ? 'Your complaint has been reopened and is back with the concerned department for further action.'
                : STEPS[activeStep].description}
          </p>
        </div>

        <ChevronDown className="mt-1 h-4 w-4 shrink-0 rotate-[-90deg] text-primary-500" />
      </div>
    </section>
  )
}

function canReopenComplaint(complaint) {
  const resolvedAt = complaint.resolvedAt?.toDate?.()
  return complaint.status === 'Resolved' && !!resolvedAt &&
    Date.now() - resolvedAt.getTime() <= REOPEN_WINDOW_MS
}

export function ComplaintDetailsPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [complaint, setComplaint] = useState(null)
  const [citizen, setCitizen] = useState(null)
  const [events, setEvents] = useState([])
  const [eventsLoaded, setEventsLoaded] = useState(false)
  const [eventsLoadError, setEventsLoadError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [zoomOpen, setZoomOpen] = useState(false)
  const [zoomScale, setZoomScale] = useState(1)
  const transitionPending = useRef(false)

  // Verification & Dispute States (#253)
  const [acceptDialogOpen, setAcceptDialogOpen] = useState(false)
  const [disputeDialogOpen, setDisputeDialogOpen] = useState(false)
  const [acceptRating, setAcceptRating] = useState(5)
  const [acceptComment, setAcceptComment] = useState('')
  const [disputeReason, setDisputeReason] = useState(DISPUTE_REASONS[0])
  const [disputeExplanation, setDisputeExplanation] = useState('')
  const [disputePhotoFile, setDisputePhotoFile] = useState(null)
  const [disputePhotoPreview, setDisputePhotoPreview] = useState(null)
  const [disputeVoiceNote, setDisputeVoiceNote] = useState(null)
  const disputeFileInputRef = useRef(null)
  const [isChatDrawerOpen, setIsChatDrawerOpen] = useState(false)
  const [upvoteState, setUpvoteState] = useState({ upvoted: false, upvotesCount: 0 })
  const [upvoting, setUpvoting] = useState(false)

  useEffect(() => {
    if (!complaint?.reportedBy) return
    if (user?.uid === complaint.reportedBy) {
      setCitizen({
        name: user.name || user.displayName,
        email: user.email,
      })
    }
    let active = true
    getDoc(doc(db, 'users', complaint.reportedBy))
      .then((snap) => {
        if (!active || !snap.exists()) return
        setCitizen((prev) => ({ ...prev, ...snap.data() }))
      })
      .catch(() => {
        // Fallback remains
      })
    return () => {
      active = false
    }
  }, [complaint?.reportedBy, user?.uid, user?.name, user?.displayName, user?.email])

  useEffect(() => {
    if (!complaint?.id) return
    const fallbackUpvoters = Array.isArray(complaint.upvoterUids)
      ? complaint.upvoterUids
      : (Array.isArray(complaint.upvotedBy) ? complaint.upvotedBy : [])
    const fallbackCount =
      typeof complaint.upvotesCount === 'number'
        ? complaint.upvotesCount
        : fallbackUpvoters.length

    setUpvoteState({
      upvoted: Boolean(user?.uid && fallbackUpvoters.includes(user.uid)),
      upvotesCount: fallbackCount,
    })

    let active = true
    getUpvoteState(complaint.id, user?.uid, { fallbackCount })
      .then((state) => {
        if (!active) return
        setUpvoteState({
          upvoted: state.upvoted || Boolean(user?.uid && fallbackUpvoters.includes(user.uid)),
          upvotesCount: Math.max(state.upvotesCount, fallbackCount),
        })
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [complaint?.id, complaint?.upvotesCount, complaint?.upvoterUids, complaint?.upvotedBy, user?.uid])

  const handleToggleSupport = async () => {
    if (!user) {
      toast.error('Please sign in to support this issue.')
      return
    }
    if (!complaint?.id || upvoting) return

    const prevState = upvoteState
    const nextUpvoted = !prevState.upvoted
    const nextCount = Math.max(0, prevState.upvotesCount + (nextUpvoted ? 1 : -1))

    // Optimistic UI update
    setUpvoteState({ upvoted: nextUpvoted, upvotesCount: nextCount })
    setUpvoting(true)

    try {
      const result = await toggleUpvote(complaint.id, user.uid)
      setUpvoteState({
        upvoted: result.upvoted,
        upvotesCount: result.upvotesCount !== undefined ? result.upvotesCount : nextCount,
      })
    } catch (err) {
      console.error('Support toggle failed:', err)
      setUpvoteState(prevState)
      toast.error('Failed to update support status.')
    } finally {
      setUpvoting(false)
    }
  }

  const handlePrintReceipt = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print()
    }
  }

  useEffect(() => {
    let cancelled = false
    let unsubEvents
    let unsubComplaint

    setLoading(true)
    setNotFound(false)
    setLoadError(false)
    setComplaint(null)
    setEvents([])
    setEventsLoaded(false)
    setEventsLoadError(false)

    const loadComplaint = async () => {
      try {
        const documentId = await resolveCitizenComplaintDocumentId(id, user?.uid)
        if (cancelled) return

        if (!documentId) {
          setNotFound(true)
          setLoading(false)
          return
        }

        if (documentId && documentId !== id) {
          navigate(`/complaints/${documentId}`, { replace: true })
          return
        }

        unsubEvents = onSnapshot(
          collection(db, `issues/${documentId}/events`),
          (snap) => {
            if (cancelled) return

            if (snap?.docs) {
              const list = snap.docs.map((d) => ({
                id: d.id,
                ...d.data(),
              }))
              setEvents(sortEvents(list))
            }
            setEventsLoaded(true)
            setEventsLoadError(false)
          },
          (error) => {
            console.error('ComplaintDetails events Firestore error:', error)
            if (!cancelled) {
              setEventsLoaded(true)
              setEventsLoadError(true)
            }
          },
        )

        unsubComplaint = onSnapshot(
          doc(db, 'issues', documentId),
          (snap) => {
            if (cancelled) return

            if (snap.exists()) {
              setComplaint({ id: snap.id, ...snap.data() })
              setNotFound(false)
            } else {
              setNotFound(true)
            }

            setLoading(false)
          },
          (error) => {
            if (cancelled) return

            console.error('ComplaintDetails Firestore error:', error)
            setLoadError(true)
            setLoading(false)
          },
        )
      } catch (error) {
        if (cancelled) return

        console.error('Error loading complaint:', error)
        setLoadError(true)
        setLoading(false)
      }
    }

    loadComplaint()

    return () => {
      cancelled = true
      unsubEvents?.()
      unsubComplaint?.()
    }
  }, [id, navigate, user?.uid])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary-600 border-t-transparent" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="h-12 w-12 text-gray-300 dark:text-gray-600 mb-4" />
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Unable to load complaint
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Please check your connection and try again.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={() => window.location.reload()}
        >
          Try Again
        </Button>
      </div>
    )
  }

  if (notFound || !complaint) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <AlertTriangle className="h-12 w-12 text-gray-300 dark:text-gray-600 mb-4" />
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Complaint not found
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          This complaint does not exist or has been removed.
        </p>
        <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate('/my-reports')}>
          Back to My Reports
        </Button>
      </div>
    )
  }

  const lastUpdated = complaint.updatedAt?.toDate?.() || complaint.createdAt?.toDate?.()
  const slaTarget = getSlaTargetDate(complaint.createdAt, complaint.category, complaint.department)
  const isOwner = Boolean(user?.uid && complaint?.reportedBy === user?.uid)
  const isPendingVerification = complaint.status === 'Pending Verification'
  const isVerificationExpired = Boolean(
    complaint.verificationDeadline?.toDate &&
    complaint.verificationDeadline.toDate().getTime() <= Date.now()
  )
  const canVerifyOrDispute = isOwner && isPendingVerification && !isVerificationExpired
  const mergedUids = complaint?.mergedReporters || complaint?.mergedFromUids || []
  const isMergedViewer = Boolean(
    user?.uid &&
    !isOwner &&
    complaint.status !== 'Merged - Duplicate' &&
    Array.isArray(mergedUids) &&
    mergedUids.includes(user?.uid)
  )
  const canReopen = isOwner && canReopenComplaint(complaint)
  const isEvidenceErased =
    complaint.evidenceErased === true ||
    complaint.photos?.[0]?.tombstone === true ||
    complaint.imageTombstone?.tombstone === true
  const rawInitialPhoto = complaint.imageUrl || complaint.photos?.[0]
  const initialPhoto =
    rawInitialPhoto && typeof rawInitialPhoto === 'object' && rawInitialPhoto.tombstone
      ? null
      : typeof rawInitialPhoto === 'string'
      ? rawInitialPhoto
      : rawInitialPhoto?.downloadUrl || rawInitialPhoto?.url || null
  const resolutionPhoto = getResolutionPhoto(complaint)

  const timelineEvents = events.map((evt) => ({
    ...evt,
    formattedDate: formatEventDate(evt.timestamp),
  }))

  const handleReopen = async () => {
    if (transitionPending.current) return
    if (!canReopen) {
      toast.error('This complaint is no longer eligible for reopening')
      return
    }
    const reason = sanitizeMarkdown(feedback)
    if (!reason) {
      toast.error('Please tell us what is still not fixed')
      return
    }
    transitionPending.current = true
    setSaving(true)
    try {
      await commitComplaintTransition(
        id,
        'Resolved',
        {
          status: 'Reopened',
          isEscalated: true,
          escalatedAt: serverTimestamp(),
          escalationReason: 'Reopened after resolution',
          reopenReason: reason,
          reopenedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        current => ({
          recipientUid: null,
          recipientRole: 'admin',
          senderUid: user.uid,
          issueId: current.complaintId || id,
          type: 'status_update',
          title: 'Complaint Reopened',
          message: `A citizen reopened a resolved complaint: ${reason}`,
        }),
        canReopenComplaint,
        current => ({
          actorUid: user.uid,
          action: 'Status changed',
          previousStatus: current.status,
          newStatus: 'Reopened',
          remarks: reason,
        })
      )
      toast.success('Complaint reopened')
      setReopenOpen(false)
      setFeedback('')
    } catch (err) {
      toast.error('Failed to reopen complaint')
      console.error(err)
    } finally {
      transitionPending.current = false
      setSaving(false)
    }
  }

 feat/435-resolution-feedback
  const handleSubmitFeedback = async () => {
    if (!user?.uid || !complaint || complaint.reportedBy !== user.uid) {
      toast.error('Only the complaint owner can submit feedback')
      return
    }

    if (complaint.status !== 'Resolved') {
      toast.error('Feedback can only be submitted for resolved complaints')
      return
    }

    if (complaint.feedback) {
      toast.error('Feedback has already been submitted')
      return
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      toast.error('Please select a star rating from 1 to 5')
      return
    }

    const comment = feedbackComment.trim()
    if (comment.length > 2000) {
      toast.error('Feedback comments must be 2000 characters or fewer')
      return
    }

    setSubmittingFeedback(true)
    try {
      await updateDoc(doc(db, 'issues', complaint.id), {
        feedback: {
          rating,
          comment,
          submittedBy: user.uid,
          submittedAt: serverTimestamp(),

  const handleAcceptResolution = async () => {
    if (transitionPending.current) return
    if (!canVerifyOrDispute) {
      toast.error('This complaint is not eligible for resolution acceptance')
      return
    }

    transitionPending.current = true
    setSaving(true)
    try {
      await acceptComplaintResolution(
        id,
        { uid: user.uid, role: 'citizen' },
        {
          rating: acceptRating || 5,
          comment: acceptComment ? sanitizeMarkdown(acceptComment) : '',
        }
      )
      toast.success('Resolution accepted! Thank you for verifying.')
      setAcceptDialogOpen(false)
    } catch (err) {
      console.error('Accept resolution error:', err)
      toast.error(err.message || 'Failed to accept resolution')
    } finally {
      transitionPending.current = false
      setSaving(false)
    }
  }

  const handleDisputePhotoChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setDisputePhotoFile(file)
    const reader = new FileReader()
    reader.onload = (event) => {
      setDisputePhotoPreview(event.target?.result)
    }
    reader.readAsDataURL(file)
  }

  const handleDisputeResolution = async () => {
    if (transitionPending.current) return
    if (!canVerifyOrDispute) {
      toast.error('This complaint is not eligible for dispute')
      return
    }

    const explanation = sanitizeMarkdown(disputeExplanation).trim()
    if (!explanation) {
      toast.error('Please describe what remains unresolved')
      return
    }

    transitionPending.current = true
    setSaving(true)
    const uploadedArtifacts = []
    try {
      const evidence = []

      if (disputePhotoFile) {
        const photoResult = await uploadDisputePhoto(disputePhotoFile, id)
        if (photoResult) {
          evidence.push(photoResult)
          if (photoResult.path) uploadedArtifacts.push(photoResult.path)
        }
      }

      if (disputeVoiceNote?.blob) {
        const audioResult = await uploadDisputeAudio(
          disputeVoiceNote.blob,
          id,
          disputeVoiceNote.durationSeconds
        )
        if (audioResult) {
          evidence.push(audioResult)
          if (audioResult.path) uploadedArtifacts.push(audioResult.path)
        }
      }

      await disputeComplaintResolution(
        id,
        {
          reason: disputeReason,
          explanation,
          evidence,

        },
        { uid: user.uid, role: 'citizen' }
      )

      toast.success('Dispute submitted for administrative review')
      setDisputeDialogOpen(false)
      setDisputeExplanation('')
      setDisputePhotoFile(null)
      setDisputePhotoPreview(null)
      setDisputeVoiceNote(null)
    } catch (err) {
 feat/435-resolution-feedback
      toast.error('Unable to submit feedback. Please refresh and try again.')
      console.error('Feedback submission failed:', err)

      console.error('Dispute resolution error:', err)
      if (uploadedArtifacts.length > 0) {
        await deleteComplaintEvidence(uploadedArtifacts).catch(() => {})
      }
      toast.error(err.message || 'Failed to submit dispute')

    } finally {
      transitionPending.current = false
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="print:hidden">
        <motion.div
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/my-reports')}
            className="gap-2 mb-6 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          >
            <ArrowLeft className="h-4 w-4" /> Back to My Reports
          </Button>
        </motion.div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <MilestoneCelebrationBanner complaint={complaint} />

            {isOwner && complaint.status === 'Resolved' && (
              <ResolutionFeedbackWidget
                key={id}
                issueId={id}
                title={complaint.title}
                feedback={complaint.feedback}
              />
            )}

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
            >
              <Card>
                <CardContent className="p-6">
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="text-xs font-mono text-gray-400 dark:text-gray-500">{getDisplayId(complaint)}</span>
                        <Badge variant={statusVariant[complaint.status] || 'default'} className="capitalize">
                          {complaint.status}
                        </Badge>
                        <SlaBadge complaint={complaint} />
                      </div>
                      <h1 className="text-xl font-bold text-gray-900 dark:text-white mt-1">{complaint.title}</h1>
                      {isOwner && complaint.completionOtp && complaint.status !== 'Resolved' && (
                        <div
                          data-testid="citizen-completion-otp-card"
                          className="mt-3 rounded-lg border border-blue-200 bg-blue-50/80 p-3 text-xs dark:border-blue-900/50 dark:bg-blue-950/30 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="font-semibold text-blue-950 dark:text-blue-100">
                              On-Site Verification OTP
                            </p>
                            <p className="text-blue-800/80 dark:text-blue-300/80 mt-0.5">
                              Share this 4-digit OTP with the field technician only after work is completed.
                            </p>
                          </div>
                          <span className="font-mono text-lg font-bold tracking-widest rounded-md bg-white dark:bg-gray-900 px-3 py-1.5 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 shrink-0">
                            {complaint.completionOtp}
                          </span>
                        </div>
                      )}
                      {complaint.status === 'Merged - Duplicate' && (
                        <div className="mt-3 rounded-lg border border-purple-200 bg-purple-50 p-3 text-sm dark:border-purple-900/50 dark:bg-purple-900/20">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <GitMerge className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
                              <span className="font-medium text-purple-900 dark:text-purple-200">
                                Consolidated with ticket: <span className="font-mono font-semibold">{complaint.masterDisplayId || complaint.mergedInto || 'CMP-XXXX-XXXX'}</span>
                              </span>
                            </div>
                            {(complaint.masterTicketId || complaint.mergedIntoId || complaint.mergedInto) && (
                              <Button
                                variant="outline"
                                size="sm"
                                data-testid="view-master-ticket-btn"
                                className="h-7 text-xs gap-1 border-purple-300 dark:border-purple-800 text-purple-700 dark:text-purple-300"
                                onClick={() => navigate(`/complaints/${complaint.masterTicketId || complaint.mergedIntoId || complaint.mergedInto}`)}
                              >
                                <ExternalLink className="h-3 w-3" /> View Master Ticket
                              </Button>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-purple-700 dark:text-purple-300">
                            This issue was merged with an existing report and is being resolved jointly.
                          </p>
                        </div>
                      )}
                      {isMergedViewer && (
                        <div className="mt-3 rounded-lg border border-purple-200 bg-purple-50 p-3 text-sm dark:border-purple-900/50 dark:bg-purple-900/20">
                          <div className="flex items-center gap-2">
                            <GitMerge className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
                            <span className="font-medium text-purple-900 dark:text-purple-200">
                              Primary Consolidated Ticket
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-purple-700 dark:text-purple-300">
                            Your reported issue was consolidated into this primary grievance. Updates and resolution progress on this ticket apply jointly to all merged reports.
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <SupportUpvoteButton
                        upvoted={upvoteState.upvoted}
                        count={upvoteState.upvotesCount}
                        disabled={upvoting}
                        onToggle={handleToggleSupport}
                      />
                      {canVerifyOrDispute && (
                        <>
                          <Button
                            size="sm"
                            className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                            onClick={() => setAcceptDialogOpen(true)}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Accept Resolution
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5 border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-950/40"
                            onClick={() => setDisputeDialogOpen(true)}
                          >
                            <XCircle className="h-4 w-4" />
                            Dispute Resolution
                          </Button>
                        </>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        data-testid="open-resolution-chat-btn"
                        className="gap-1.5 border-primary-300 text-primary-700 hover:bg-primary-50 dark:border-primary-700 dark:text-primary-300 dark:hover:bg-primary-950/40"
                        onClick={() => setIsChatDrawerOpen(true)}
                      >
                        <MessageSquare className="h-4 w-4 text-primary-600" />
                        Resolution Chat
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        onClick={handlePrintReceipt}
                      >
                        <Printer className="h-4 w-4" />
                        Print Official Receipt
                      </Button>
                      {canReopen && (
                        <Button
                          variant="destructive"
                          size="sm"
                          data-testid="dispute-reopen-btn"
                          className="shrink-0 gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
                          onClick={() => setReopenOpen(true)}
                        >
                          <AlertTriangle className="h-4 w-4" />
                          Dispute Resolution ({getDisputeHoursRemaining(complaint.resolvedAt?.toDate?.())}h left)
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 py-4 border-y border-gray-100 dark:border-gray-800">
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Category</p>
                      {complaint.category ? (
                        <CategoryAvatar category={complaint.category} size="xs" />
                      ) : (
                        <p className="text-sm font-medium text-gray-900 dark:text-white mt-0.5">-</p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Department</p>
                      <DepartmentCrest
                        department={complaint.department}
                        category={complaint.category}
                        size="xs"
                      />
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">Created</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-white mt-0.5">
                        {complaint.createdAt?.toDate?.().toLocaleDateString() || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">Updated</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-white mt-0.5">
                        {lastUpdated?.toLocaleDateString() || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">SLA Target</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-white mt-0.5">
                        {slaTarget
                          ? slaTarget.toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })
                          : '-'}
                      </p>
                    </div>
                  </div>

                  <SlaCountdown complaint={complaint} className="mt-4" />

                  {complaint.status === 'Pending Verification' && (
                    <div className="mt-4 rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-4 shadow-sm dark:border-amber-900/40 dark:from-amber-950/30 dark:to-orange-950/20">
                      <div className="flex items-start gap-3">
                        <div className="rounded-full bg-amber-100 p-2 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300">
                          <ShieldCheck className="h-5 w-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                              Resolution Verification Required
                            </h4>
                            {complaint.verificationDeadline?.toDate && (
                              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/80 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                                <Clock className="h-3.5 w-3.5" />
                                <span>
                                  {complaint.verificationDeadline.toDate().getTime() > Date.now()
                                    ? `Review window: ${Math.max(1, Math.ceil((complaint.verificationDeadline.toDate().getTime() - Date.now()) / (24 * 60 * 60 * 1000)))} day(s) remaining`
                                    : 'Auto-verification pending'}
                                </span>
                              </div>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-amber-800/90 dark:text-amber-300/90">
                            The department has submitted proof of work completion. Please inspect the resolution photo and notes below. If satisfied, accept the resolution or submit a dispute within 5 days.
                          </p>
                          {canVerifyOrDispute && (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <Button
                                size="sm"
                                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={() => setAcceptDialogOpen(true)}
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                Accept Resolution
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="gap-1.5 border-amber-400 bg-white/80 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-gray-900 dark:text-amber-300"
                                onClick={() => setDisputeDialogOpen(true)}
                              >
                                <XCircle className="h-4 w-4" />
                                Dispute Resolution
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {complaint.status === 'Disputed' && (
                    <div className="mt-4 rounded-xl border border-red-200 bg-gradient-to-r from-red-50 to-rose-50 p-4 shadow-sm dark:border-red-900/40 dark:from-red-950/30 dark:to-rose-950/20">
                      <div className="flex items-start gap-3">
                        <div className="rounded-full bg-red-100 p-2 text-red-700 dark:bg-red-900/60 dark:text-red-300">
                          <AlertTriangle className="h-5 w-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-bold text-red-900 dark:text-red-200">
                            Resolution Under Administrative Dispute Review
                          </h4>
                          <p className="mt-1 text-xs text-red-800/90 dark:text-red-300/90">
                            You disputed this resolution. A municipal administrator is independently evaluating your evidence against officer completion records.
                          </p>
                          {complaint.dispute && (
                            <div className="mt-2.5 rounded-lg border border-red-200 bg-white/70 p-3 text-xs dark:border-red-900/40 dark:bg-gray-900/60">
                              <p className="font-semibold text-red-900 dark:text-red-200">
                                Dispute Reason: <span className="font-normal">{complaint.dispute.reason}</span>
                              </p>
                              {complaint.dispute.explanation && (
                                <p className="mt-1 text-gray-700 dark:text-gray-300">
                                  {complaint.dispute.explanation}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {complaint.autoVerified && (
                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-xs text-blue-700 dark:bg-blue-950/30 dark:text-blue-300">
                      <Clock className="h-3.5 w-3.5" />
                      <span>Auto-verified upon expiration of the 5-day citizen review window</span>
                    </div>
                  )}

                  <div className="mt-4">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">Description</h3>
                    <SafeMarkdown content={complaint.description} as="div" className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed" />
                  </div>

                  {isEvidenceErased ? (
                    <div className="mt-5 pt-4 border-t border-gray-100 dark:border-gray-800">
                      <EvidenceTombstone
                        erasedAt={complaint.evidenceErasedAt}
                        policyVersion={complaint.retentionPolicyVersion}
                      />
                    </div>
                  ) : (initialPhoto || resolutionPhoto) ? (
                    <div className="mt-5 pt-4 border-t border-gray-100 dark:border-gray-800">
                      <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2 flex items-center gap-1.5">
                        <Camera className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                        {initialPhoto && resolutionPhoto ? 'Before & After Visual Verification' : 'Photo Evidence'}
                      </h3>
                      {initialPhoto && resolutionPhoto && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                          Interactive comparison: Drag the slider horizontally to compare the reported issue (Before) against the verified resolution proof (After).
                        </p>
                      )}
                      <div className="relative group inline-block w-full max-w-xl overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
                        <ResolutionProofSlider
                          beforePhoto={initialPhoto}
                          afterPhoto={resolutionPhoto}
                          onImageClick={() => setZoomOpen(true)}
                        />
                        <button
                          type="button"
                          onClick={() => setZoomOpen(true)}
                          className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white text-xs font-medium cursor-pointer"
                          aria-label="Zoom in on photo evidence"
                        >
                          <ZoomIn className="h-4 w-4" />
                          Click to zoom
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {complaint.status === 'Rejected' && complaint.rejectionReason && (
                    <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm dark:bg-red-900/20">
                      <p className="font-medium text-red-700 dark:text-red-300">Reason for rejection</p>
                      <p className="mt-1 text-gray-700 dark:text-gray-300">{complaint.rejectionReason}</p>
                    </div>
                  )}

                  {complaint.status === 'Reopened' && complaint.reopenReason && (
                    <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm dark:bg-amber-900/20">
                      <p className="font-medium text-amber-800 dark:text-amber-300">Your reopen feedback</p>
                      <SafeMarkdown content={complaint.reopenReason} as="div" className="mt-1 text-gray-700 dark:text-gray-300" />
                    </div>
                  )}

                  <ComplaintAudioPlayer audioNote={complaint.audioNote} />

                  <div className="mt-4 flex items-start gap-2 text-sm text-gray-500 dark:text-gray-400">
                    <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
                    <span>{complaint.address}</span>
                  </div>
                  <div className="mt-1 flex items-start gap-2 text-sm text-gray-500 dark:text-gray-400">
                    <CalendarDays className="h-4 w-4 mt-0.5 shrink-0" />
                    <span>Submitted on {complaint.createdAt?.toDate?.().toLocaleDateString() || '-'}</span>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.1 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ClipboardCheck className="h-5 w-5 text-primary-600 dark:text-primary-400" />
                    Status Timeline
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {complaint.status !== 'Merged - Duplicate' && (
                    <ComplaintStatusStepper status={complaint.status} />
                  )}

                  {eventsLoadError ? (
                    <p className="text-sm text-red-600 dark:text-red-400">
                      Timeline history could not be loaded. Please try again later.
                    </p>
                  ) : !eventsLoaded ? (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      Loading timeline history...
                    </p>
                  ) : timelineEvents.length === 0 ? (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      Timeline history is unavailable for this complaint.
                    </p>
                  ) : (
                    <div className="relative ml-2">
                      <div className="absolute left-[7px] top-1 bottom-1 w-0.5 bg-gray-200 dark:bg-gray-800" />
                      <div className="space-y-6">
                        {timelineEvents.map((evt, i) => (
                          <motion.div
                            key={evt.id || i}
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.3, delay: i * 0.08 }}
                            className="relative flex gap-4"
                          >
                            <div className="relative z-10 mt-1 flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full border-2 border-primary-600 bg-primary-600 dark:border-primary-400 dark:bg-primary-400">
                              <div className="h-1.5 w-1.5 rounded-full bg-white" />
                            </div>
                            <div className="flex-1 min-w-0 pb-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="text-sm font-medium text-gray-900 dark:text-white capitalize">
                                  {evt.action}
                                </p>
                                {evt.formattedDate && (
                                  <span className="text-xs text-gray-400 dark:text-gray-500 shrink-0">
                                    {evt.formattedDate}
                                  </span>
                                )}
                              </div>
                              {evt.previousStatus && evt.newStatus && evt.previousStatus !== evt.newStatus && (
                                <p className="text-xs font-medium text-primary-600 dark:text-primary-400 mt-0.5">
                                  {evt.previousStatus} &rarr; {evt.newStatus}
                                </p>
                              )}
                              {evt.remarks && (
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 leading-relaxed">
                                  {evt.remarks}
                                </p>
                              )}
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>


          </div>

          <div className="space-y-6">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.15 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="h-5 w-5 text-primary-600 dark:text-primary-400" />
                    Resolution Notes
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="rounded-lg bg-gray-50 dark:bg-gray-800/50 p-4">
                    {complaint.resolutionNotes ? (
                      <>
                        <div className="flex items-center gap-2 mb-2">
                          <DepartmentCrest
                            department={complaint.department}
                            category={complaint.category}
                            size="xs"
                          />
                        </div>
                        <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">{complaint.resolutionNotes}</p>
                      </>
                    ) : (
                      <p className="text-sm text-gray-400 dark:text-gray-500">No resolution notes yet.</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.2 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MapPin className="h-5 w-5 text-primary-600 dark:text-primary-400" />
                    Location
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ComplaintLocationMap latitude={complaint.latitude} longitude={complaint.longitude} address={complaint.address} height="240px" />
                </CardContent>
              </Card>
            </motion.div>
          </div>
        </div>

        <Dialog open={reopenOpen} onOpenChange={setReopenOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Dispute Resolution & Reopen Issue</DialogTitle>
              <DialogDescription>
                Tell us what is still not fixed on-site. Complaints can be disputed and reopened within the 48-hour Dispute Resolution window if the problem persists on-site.
              </DialogDescription>
            </DialogHeader>
            <textarea
              rows={4}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Describe what is still wrong..."
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setReopenOpen(false)}>Cancel</Button>
              <Button onClick={handleReopen} disabled={saving}>
                {saving ? 'Submitting...' : 'Reopen'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Accept Resolution Dialog (#253) */}
        <Dialog open={acceptDialogOpen} onOpenChange={setAcceptDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Accept Resolution</DialogTitle>
              <DialogDescription>
                Confirm that the reported civic grievance has been satisfactorily resolved by the municipal field team.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Satisfaction Rating (Optional)
                </label>
                <div className="mt-1 flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setAcceptRating(star)}
                      className={`text-2xl transition-colors ${
                        star <= acceptRating ? 'text-amber-400' : 'text-gray-300 dark:text-gray-600'
                      }`}
                      aria-label={`${star} star`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">
                    {acceptRating === 5 ? 'Excellent' : acceptRating === 4 ? 'Good' : acceptRating === 3 ? 'Average' : 'Needs improvement'}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Feedback or Comments (Optional)
                </label>
                <textarea
                  rows={3}
                  value={acceptComment}
                  onChange={(e) => setAcceptComment(e.target.value)}
                  placeholder="Share any comments regarding the work done..."
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAcceptDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleAcceptResolution} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {saving ? 'Verifying...' : 'Confirm Resolution'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Dispute Resolution Dialog (#253) */}
        <Dialog open={disputeDialogOpen} onOpenChange={setDisputeDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Dispute Complaint Resolution</DialogTitle>
              <DialogDescription>
                If the grievance was not resolved or the quality is unacceptable, submit structured dispute evidence for administrative escalation.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Dispute Reason <span className="text-red-500">*</span>
                </label>
                <select
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                >
                  <option value="WORK_INCOMPLETE">Work Incomplete - Issue persists partially or fully</option>
                  <option value="INCORRECT_LOCATION">Incorrect Location - Officer resolved wrong site</option>
                  <option value="POOR_QUALITY">Poor Quality - Repair is substandard or temporary</option>
                  <option value="OTHER">Other - See detailed explanation</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Detailed Explanation <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  value={disputeExplanation}
                  onChange={(e) => setDisputeExplanation(e.target.value)}
                  placeholder="Explain why this resolution is unacceptable and what remains to be fixed..."
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Dispute Photo Proof (Optional, Recommended)
                </label>
                <input
                  ref={disputeFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/jpg"
                  className="hidden"
                  onChange={handleDisputePhotoChange}
                  disabled={saving}
                />
                {!disputePhotoPreview ? (
                  <button
                    type="button"
                    onClick={() => disputeFileInputRef.current?.click()}
                    disabled={saving}
                    className="mt-1 w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 p-3 text-xs text-gray-600 hover:border-primary-500 dark:border-gray-700 dark:text-gray-400"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Upload photo of current site condition</span>
                  </button>
                ) : (
                  <div className="mt-1 relative inline-block">
                    <img
                      src={disputePhotoPreview}
                      alt="Dispute evidence preview"
                      className="h-24 w-32 rounded-md object-cover border border-gray-200 dark:border-gray-700"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setDisputePhotoFile(null)
                        setDisputePhotoPreview(null)
                      }}
                      className="absolute -top-1.5 -right-1.5 rounded-full bg-red-600 p-0.5 text-white shadow hover:bg-red-700"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Voice Note (Optional)
                </label>
                <div className="mt-1">
                  <VoiceRecorder
                    onRecordingComplete={setDisputeVoiceNote}
                    disabled={saving}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDisputeDialogOpen(false)}>Cancel</Button>
              <Button
                onClick={handleDisputeResolution}
                disabled={saving || !disputeExplanation.trim()}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {saving ? 'Submitting...' : 'Submit Dispute'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={zoomOpen}
          onOpenChange={(open) => {
            setZoomOpen(open)
            if (!open) setZoomScale(1)
          }}
        >
          <DialogContent className="max-w-3xl p-4 sm:p-6">
            <DialogHeader className="mb-2">
              <div className="flex items-center justify-between pr-8">
                <DialogTitle>Photo Evidence</DialogTitle>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 rounded-md border border-gray-200 dark:border-gray-700 px-1 py-0.5 text-xs">
                    <button
                      type="button"
                      disabled={zoomScale <= 0.75}
                      onClick={() => setZoomScale((s) => Math.max(0.5, s - 0.25))}
                      className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded disabled:opacity-40"
                      title="Zoom out"
                      aria-label="Zoom out"
                    >
                      <ZoomOut className="h-3.5 w-3.5 text-gray-700 dark:text-gray-300" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomScale(1)}
                      className="px-1.5 py-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded font-mono text-[11px] text-gray-700 dark:text-gray-300"
                      title="Reset zoom"
                      aria-label="Reset zoom"
                    >
                      {Math.round(zoomScale * 100)}%
                    </button>
                    <button
                      type="button"
                      disabled={zoomScale >= 3}
                      onClick={() => setZoomScale((s) => Math.min(3, s + 0.25))}
                      className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded disabled:opacity-40"
                      title="Zoom in"
                      aria-label="Zoom in"
                    >
                      <ZoomIn className="h-3.5 w-3.5 text-gray-700 dark:text-gray-300" />
                    </button>
                  </div>

                  {(initialPhoto || resolutionPhoto) && (
                    <a
                      href={initialPhoto || resolutionPhoto}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-normal text-primary-600 dark:text-primary-400 hover:underline ml-1"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open original
                    </a>
                  )}
                </div>
              </div>
              <DialogDescription>
                Visual proof attached to {getDisplayId(complaint)}
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center justify-center max-h-[70vh] overflow-auto rounded-lg bg-black/5 dark:bg-black/40 p-2">
              <img
                src={initialPhoto || resolutionPhoto}
                alt="Enlarged complaint evidence"
                style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center center' }}
                className={`max-h-[65vh] w-auto max-w-full object-contain rounded-md transition-transform duration-150 ${
                  zoomScale === 1 ? 'cursor-zoom-in' : 'cursor-zoom-out'
                }`}
                onClick={() => setZoomScale((s) => (s === 1 ? 1.75 : 1))}
              />
            </div>
          </DialogContent>
        </Dialog>

        <ResolutionChatDrawer
          isOpen={isChatDrawerOpen}
          onClose={() => setIsChatDrawerOpen(false)}
          complaint={complaint}
          currentUser={user}
        />
      </div>

      <div className="hidden print:block print:w-full printable-receipt-wrapper">
        <PrintableGrievanceReceipt
          complaint={complaint}
          citizen={citizen}
          user={user}
        />
      </div>
    </div>
  )
}
