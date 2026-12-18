import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  collection,
  query,
  where,
  onSnapshot,
} from 'firebase/firestore'
import {
  ClipboardList,
  Clock,
  CheckCircle2,
  MapPin,
  MessageSquare,
  Upload,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  Route as RouteIcon,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { db } from '@/firebase/services'
import { useAuth } from '@/hooks/useAuth'
import { subscribeOfficerWorkOrders } from '@/firebase/workOrders'
import { uploadResolutionProof } from '@/firebase/storage'
import { submitResolutionForVerification } from '@/firebase/complaintLifecycle'
import { ResolutionChatDrawer } from '@/components/chat/ResolutionChatDrawer'
import { SlaBadge } from '@/components/common/SlaBadge'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { sanitizeText } from '@/utils/sanitize'

function formatDeadline(deadline) {
  if (!deadline) return 'No SLA deadline'
  const date = typeof deadline.toDate === 'function' ? deadline.toDate() : new Date(deadline)
  if (Number.isNaN(date.getTime())) return 'No SLA deadline'
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function isAssignedToOfficer(complaint, uid) {
  if (!complaint || !uid) return false
  return (
    complaint.assignedOfficerUid === uid ||
    complaint.assignedOfficerId === uid ||
    complaint.assignedWorker?.officerId === uid
  )
}

/**
 * Dedicated execution workspace for scoped field officers.
 * Renders only complaints assigned to the authenticated officer, with SLA deadlines,
 * ward location, resolution proof submission, and resolution chat.
 */
export function OfficerDashboardPage({
  complaintsOverride = null,
  onSubmitResolution = submitResolutionForVerification,
  onUploadProof = uploadResolutionProof,
}) {
  const { user } = useAuth()
  const [complaints, setComplaints] = useState(
    Array.isArray(complaintsOverride) ? complaintsOverride : []
  )
  const [loading, setLoading] = useState(!Array.isArray(complaintsOverride))
  const [selectedId, setSelectedId] = useState(null)
  const [resolutionNotes, setResolutionNotes] = useState('')
  const [proofFile, setProofFile] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [workOrders, setWorkOrders] = useState([])

  useEffect(() => {
    if (!user?.uid || Array.isArray(complaintsOverride)) return undefined
    return subscribeOfficerWorkOrders(
      user.uid,
      (list) => setWorkOrders(list),
      () => {}
    )
  }, [user?.uid, complaintsOverride])

  useEffect(() => {
    if (Array.isArray(complaintsOverride)) {
      setComplaints(complaintsOverride.filter((c) => isAssignedToOfficer(c, user?.uid)))
      setLoading(false)
      return undefined
    }

    if (!user?.uid) {
      setComplaints([])
      setLoading(false)
      return undefined
    }

    const byUid = new Map()
    const byId = new Map()
    let uidReady = false
    let idReady = false

    const publish = () => {
      const merged = new Map([...byId, ...byUid])
      const list = Array.from(merged.values()).filter((c) =>
        isAssignedToOfficer(c, user.uid)
      )
      setComplaints(list)
      if (uidReady && idReady) setLoading(false)
    }

    const qUid = query(
      collection(db, 'issues'),
      where('assignedOfficerUid', '==', user.uid)
    )
    const qId = query(
      collection(db, 'issues'),
      where('assignedOfficerId', '==', user.uid)
    )

    const unsubUid = onSnapshot(
      qUid,
      (snap) => {
        byUid.clear()
        snap.docs.forEach((d) => byUid.set(d.id, { id: d.id, ...d.data() }))
        uidReady = true
        publish()
      },
      () => {
        uidReady = true
        publish()
      }
    )

    const unsubId = onSnapshot(
      qId,
      (snap) => {
        byId.clear()
        snap.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }))
        idReady = true
        publish()
      },
      () => {
        idReady = true
        publish()
      }
    )

    return () => {
      unsubUid()
      unsubId()
    }
  }, [user?.uid, complaintsOverride])

  const selectedComplaint = useMemo(() => {
    if (!complaints.length) return null
    return complaints.find((c) => c.id === selectedId) || complaints[0]
  }, [complaints, selectedId])

  const stats = useMemo(() => {
    const inProgress = complaints.filter((c) => c.status === 'In Progress').length
    const pendingVerification = complaints.filter(
      (c) => c.status === 'Pending Verification'
    ).length
    return {
      total: complaints.length,
      inProgress,
      pendingVerification,
    }
  }, [complaints])

  const handleSubmitProof = async (e) => {
    e.preventDefault()
    if (!selectedComplaint || submitting) return
    if (!resolutionNotes.trim()) {
      toast.error('Please enter field resolution completion notes')
      return
    }
    if (!proofFile) {
      toast.error('Please attach a resolution proof photo')
      return
    }

    setSubmitting(true)
    try {
      const uploaded = await onUploadProof(proofFile, selectedComplaint.id)
      await onSubmitResolution(
        selectedComplaint.id,
        {
          resolutionNotes: resolutionNotes.trim(),
          resolutionProof: uploaded,
        },
        user
      )
      toast.success('Resolution submitted for citizen verification')
      setResolutionNotes('')
      setProofFile(null)
    } catch (err) {
      toast.error(err?.message || 'Failed to submit resolution proof')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Field Officer Workspace"
        description="Assigned civic grievances, SLA deadlines, and resolution proof submission"
      />

      {workOrders.length > 0 && (
        <Card className="border-primary-200 dark:border-primary-900/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <RouteIcon className="h-4 w-4 text-primary-600" />
              Assigned Route-Optimized Work Orders ({workOrders.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {workOrders.map((wo) => (
              <div
                key={wo.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 dark:border-gray-800 p-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-gray-500">
                      WO-{wo.id.slice(0, 6).toUpperCase()}
                    </span>
                    <Badge variant={wo.status === 'Completed' ? 'success' : 'default'}>
                      {wo.status}
                    </Badge>
                    <Badge variant="outline">{wo.wardId}</Badge>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    {wo.department} • {wo.ticketIds?.length || 0} stop(s) • {wo.scheduledDate || 'Today'}
                  </p>
                </div>
                <Button size="sm" variant="default" className="h-8 text-xs gap-1.5" asChild>
                  <Link to={`/officer/work-order/${wo.id}`}>
                    <RouteIcon className="h-3.5 w-3.5" /> Open Route &amp; Checklist
                  </Link>
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                Assigned Queue
              </p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {stats.total}
              </p>
            </div>
            <ClipboardList className="h-8 w-8 text-primary-600" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                In Progress
              </p>
              <p className="text-2xl font-bold text-amber-600">
                {stats.inProgress}
              </p>
            </div>
            <Clock className="h-8 w-8 text-amber-600" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                Pending Verification
              </p>
              <p className="text-2xl font-bold text-emerald-600">
                {stats.pendingVerification}
              </p>
            </div>
            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary-600" />
        </div>
      ) : complaints.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <ShieldCheck className="mx-auto h-10 w-10 text-gray-400 mb-3" />
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">
              No assigned complaints
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              You have no active grievances currently assigned to your field queue.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Assigned Tickets ({complaints.length})
            </h2>
            {complaints.map((item) => {
              const isSelected = selectedComplaint?.id === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-all ${
                    isSelected
                      ? 'border-primary-600 bg-primary-50/50 dark:bg-primary-950/30 shadow-sm'
                      : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-mono text-gray-500">
                      {item.complaintId || item.id}
                    </span>
                    <Badge variant={item.status === 'In Progress' ? 'default' : 'secondary'}>
                      {item.status}
                    </Badge>
                  </div>
                  <p className="font-semibold text-gray-900 dark:text-white line-clamp-1">
                    {sanitizeText(item.title || 'Untitled Complaint')}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {sanitizeText(item.wardName || item.address || 'Ward N/A')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDeadline(item.slaDeadline)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {selectedComplaint && (
            <div className="lg:col-span-7">
              <Card>
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-mono text-gray-500">
                        {selectedComplaint.complaintId || selectedComplaint.id}
                      </span>
                      <Badge>{selectedComplaint.status}</Badge>
                      <SlaBadge complaint={selectedComplaint} />
                    </div>
                    <CardTitle className="text-lg">
                      {sanitizeText(selectedComplaint.title)}
                    </CardTitle>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setChatOpen(true)}
                  >
                    <MessageSquare className="h-4 w-4 mr-1.5" />
                    Resolution Chat
                  </Button>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="rounded-lg bg-gray-50 dark:bg-gray-900/60 p-3 text-sm text-gray-700 dark:text-gray-300">
                    <p>{sanitizeText(selectedComplaint.description || 'No description provided.')}</p>
                    <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-500">
                      <span>Ward: {sanitizeText(selectedComplaint.wardName || selectedComplaint.ward || 'N/A')}</span>
                      <span>Location: {sanitizeText(selectedComplaint.address || 'N/A')}</span>
                      <span>SLA Target: {formatDeadline(selectedComplaint.slaDeadline)}</span>
                    </div>
                  </div>

                  {selectedComplaint.status === 'In Progress' ? (
                    <form onSubmit={handleSubmitProof} className="space-y-4 border-t pt-4">
                      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                        Submit Resolution Proof for Citizen Verification
                      </h3>
                      <div className="space-y-1.5">
                        <Label htmlFor="officer-resolution-notes">
                          Field Work Notes *
                        </Label>
                        <textarea
                          id="officer-resolution-notes"
                          rows={3}
                          value={resolutionNotes}
                          onChange={(e) => setResolutionNotes(e.target.value)}
                          placeholder="Describe the completed field repair and verification details..."
                          className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="officer-proof-file">
                          After-Completion Photo (JPG/PNG) *
                        </Label>
                        <div className="flex items-center gap-3">
                          <input
                            id="officer-proof-file"
                            type="file"
                            accept="image/jpeg,image/png"
                            onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                            className="text-sm"
                          />
                        </div>
                      </div>

                      <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
                        {submitting ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            Submitting Proof...
                          </>
                        ) : (
                          <>
                            <Upload className="h-4 w-4 mr-2" />
                            Submit for Citizen Verification
                          </>
                        )}
                      </Button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-3 text-sm text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        This ticket is currently in <strong>{selectedComplaint.status}</strong> status.
                      </span>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}

      {selectedComplaint && (
        <ResolutionChatDrawer
          isOpen={chatOpen}
          onClose={() => setChatOpen(false)}
          complaint={selectedComplaint}
          currentUser={user}
        />
      )}
    </div>
  )
}
