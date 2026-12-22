import { useState, useEffect, useMemo } from 'react'
import { toast } from 'react-hot-toast'
import { Accessibility, Search } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { AccessibilityBarrierMap } from '@/components/citizen/AccessibilityBarrierMap'
import {
  BARRIER_CATEGORIES,
  BARRIER_CATEGORY_MAP,
  BARRIER_RESOLUTION_MAP,
  BARRIER_RESOLUTION_STATUSES,
  BARRIER_SEVERITIES,
  BARRIER_SEVERITY_MAP,
  BARRIER_VERIFICATION_MAP,
  BARRIER_VERIFICATION_STATUSES,
} from '@/config/accessibility'
import {
  subscribeAccessibilityBarriers,
  subscribeBarrierHistory,
  updateBarrierOfficialStatus,
} from '@/firebase/accessibilityBarriers'

export function AdminAccessibilityAnalyticsPage() {
  const { user } = useAuth()
  const [barriers, setBarriers] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [severityFilter, setSeverityFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  const [selectedBarrier, setSelectedBarrier] = useState(null)
  const [history, setHistory] = useState([])
  const [reviewForm, setReviewForm] = useState({
    verificationStatus: 'verified',
    resolutionStatus: 'verified',
    severity: 'medium',
    note: '',
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const unsub = subscribeAccessibilityBarriers(
      (data) => {
        setBarriers(data)
        setLoading(false)
      },
      (err) => {
        console.error('Failed to load barriers:', err)
        toast.error('Failed to load accessibility reports.')
        setLoading(false)
      }
    )
    return unsub
  }, [])

  useEffect(() => {
    if (!selectedBarrier?.id) {
      setHistory([])
      return
    }
    setReviewForm({
      verificationStatus: selectedBarrier.verificationStatus || 'pending',
      resolutionStatus: selectedBarrier.resolutionStatus || 'reported',
      severity: selectedBarrier.severity || 'medium',
      note: selectedBarrier.inspectionNote || '',
    })
    return subscribeBarrierHistory(
      selectedBarrier.id,
      setHistory,
      (err) => console.error('Failed to load barrier history:', err)
    )
  }, [selectedBarrier?.id])

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return barriers.filter((b) => {
      if (categoryFilter !== 'all' && b.category !== categoryFilter) return false
      if (severityFilter !== 'all' && b.severity !== severityFilter) return false
      if (statusFilter !== 'all' && b.resolutionStatus !== statusFilter) return false
      if (!q) return true
      return [b.reportCode, b.title, b.address, b.ward]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [barriers, searchTerm, categoryFilter, severityFilter, statusFilter])

  const stats = useMemo(() => {
    const verified = barriers.filter((b) => b.verificationStatus === 'verified').length
    const unverified = barriers.filter((b) => b.verificationStatus === 'pending').length
    const resolved = barriers.filter((b) => b.resolutionStatus === 'resolved').length
    const unresolved = barriers.filter(
      (b) => b.resolutionStatus !== 'resolved' && b.resolutionStatus !== 'rejected'
    ).length
    const criticalHigh = barriers.filter(
      (b) =>
        (b.severity === 'critical' || b.severity === 'high') &&
        b.resolutionStatus !== 'resolved' &&
        b.resolutionStatus !== 'rejected'
    ).length

    const byCategory = {}
    for (const b of barriers) {
      byCategory[b.category] = (byCategory[b.category] || 0) + 1
    }

    return { total: barriers.length, verified, unverified, resolved, unresolved, criticalHigh, byCategory }
  }, [barriers])

  const handleSaveReview = async (e) => {
    e.preventDefault()
    if (!selectedBarrier) return
    try {
      setSaving(true)
      await updateBarrierOfficialStatus(selectedBarrier.id, reviewForm, user)
      toast.success('Official barrier status updated.')
      setSelectedBarrier((prev) => (prev ? { ...prev, ...reviewForm } : null))
    } catch (err) {
      toast.error(err.message || 'Failed to update barrier.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          <Accessibility className="h-6 w-6 text-primary-600" />
          Municipal Accessibility Analytics
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Monitor reported pedestrian barriers, verify citizen submissions, and prioritize urban accessibility improvements.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Reports', value: stats.total, color: 'text-gray-900 dark:text-white' },
          { label: 'Verified', value: stats.verified, color: 'text-emerald-600' },
          { label: 'Pending Review', value: stats.unverified, color: 'text-amber-600' },
          { label: 'Unresolved', value: stats.unresolved, color: 'text-orange-600' },
          { label: 'Critical / High', value: stats.criticalHigh, color: 'text-red-600' },
          { label: 'Resolved', value: stats.resolved, color: 'text-teal-600' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
          >
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{kpi.label}</p>
            <p className={`mt-1 text-2xl font-bold ${kpi.color}`}>{loading ? '—' : kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Category Distribution Bar Summary */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
        <h2 className="mb-3 text-sm font-semibold text-gray-900 dark:text-white">
          Reports by Barrier Category
        </h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {BARRIER_CATEGORIES.map((cat) => {
            const count = stats.byCategory[cat.id] || 0
            return (
              <div key={cat.id} className="rounded-lg border border-gray-100 p-2.5 text-xs dark:border-gray-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-gray-700 dark:text-gray-300">
                    {cat.label}
                  </span>
                  <span className="font-bold text-gray-900 dark:text-white">{count}</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${stats.total > 0 ? (count / stats.total) * 100 : 0}%`,
                      backgroundColor: cat.color,
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Interactive Map */}
      <AccessibilityBarrierMap
        barriers={filtered}
        onSelectBarrier={(b) => setSelectedBarrier(b)}
        heightClass="h-[360px]"
      />

      {/* Management Table & Review Panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search report code, title, ward..."
                className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="all">All Categories</option>
              {BARRIER_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="all">All Severities</option>
              {BARRIER_SEVERITIES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="all">All Statuses</option>
              {BARRIER_RESOLUTION_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-800/60">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Report</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Severity</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Verification</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-500">
                      No accessibility reports found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((b) => {
                    const sev = BARRIER_SEVERITY_MAP[b.severity] || BARRIER_SEVERITY_MAP.medium
                    const ver = BARRIER_VERIFICATION_MAP[b.verificationStatus] || BARRIER_VERIFICATION_MAP.pending
                    const res = BARRIER_RESOLUTION_MAP[b.resolutionStatus] || BARRIER_RESOLUTION_MAP.reported
                    return (
                      <tr
                        key={b.id}
                        onClick={() => setSelectedBarrier(b)}
                        className={`cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/40 ${
                          selectedBarrier?.id === b.id ? 'bg-primary-50/60 dark:bg-primary-950/30' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900 dark:text-white">{b.title}</p>
                          <p className="text-xs text-gray-500">
                            {b.reportCode} &bull; {BARRIER_CATEGORY_MAP[b.category]?.label || b.category}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${sev.badgeClass}`}>
                            {sev.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ver.badgeClass}`}>
                            {ver.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${res.badgeClass}`}>
                            {res.label}
                          </span>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Review Panel */}
        <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          {!selectedBarrier ? (
            <p className="py-12 text-center text-sm text-gray-500">
              Select a barrier report to review, verify, or update resolution status.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white">{selectedBarrier.title}</h3>
                <p className="text-xs text-gray-500">
                  {selectedBarrier.reportCode} &bull; Confirmations: {selectedBarrier.communityConfirmations || 0} &bull; Flags: {selectedBarrier.communityFlags || 0}
                </p>
              </div>
              <form onSubmit={handleSaveReview} className="space-y-3">
                <label className="block space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
                  Verification Status
                  <select
                    value={reviewForm.verificationStatus}
                    onChange={(e) => setReviewForm((f) => ({ ...f, verificationStatus: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  >
                    {BARRIER_VERIFICATION_STATUSES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
                  Resolution Status
                  <select
                    value={reviewForm.resolutionStatus}
                    onChange={(e) => setReviewForm((f) => ({ ...f, resolutionStatus: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  >
                    {BARRIER_RESOLUTION_STATUSES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
                  Severity
                  <select
                    value={reviewForm.severity}
                    onChange={(e) => setReviewForm((f) => ({ ...f, severity: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  >
                    {BARRIER_SEVERITIES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
                  Inspection Note {reviewForm.verificationStatus === 'rejected' && '(Required)'}
                  <textarea
                    rows={2}
                    required={reviewForm.verificationStatus === 'rejected'}
                    value={reviewForm.note}
                    onChange={(e) => setReviewForm((f) => ({ ...f, note: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Official Review'}
                </button>
              </form>

              <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
                <p className="mb-2 text-xs font-semibold text-gray-700 dark:text-gray-200">
                  History ({history.length})
                </p>
                <div className="max-h-40 space-y-2 overflow-y-auto text-xs">
                  {history.map((h) => (
                    <div key={h.id} className="rounded border border-gray-100 p-2 dark:border-gray-800">
                      <p className="font-medium text-gray-800 dark:text-gray-200">
                        {h.action?.replaceAll('_', ' ')} ({h.actorRole})
                      </p>
                      <p className="text-gray-500">{h.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
