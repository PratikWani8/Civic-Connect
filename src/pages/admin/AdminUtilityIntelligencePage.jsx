import { useState, useEffect, useMemo } from 'react'
import { toast } from 'react-hot-toast'
import {
  AlertTriangle,
  Download,
  FileText,
  Layers,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  Trash2,
  Wrench,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { UndergroundUtilityMap } from '@/components/admin/UndergroundUtilityMap'
import {
  CONFLICT_DISCLAIMER,
  CONFLICT_STATUSES,
  CONFLICT_STATUS_MAP,
  DEFAULT_RISK_CONFIG,
  EXCAVATION_STATUSES,
  MUNICIPAL_DEPARTMENTS,
  RISK_LEVELS,
  RISK_LEVEL_MAP,
  STATUSES_REQUIRING_REASON,
  UTILITY_CATEGORIES,
  UTILITY_CATEGORY_MAP,
  VERIFICATION_STATUSES,
  VERIFICATION_STATUS_MAP,
} from '@/config/undergroundUtilities'
import {
  createExcavation,
  createUtility,
  deleteExcavation,
  deleteUtility,
  getRiskConfig,
  runConflictAnalysisForExcavation,
  subscribeConflictHistory,
  subscribeConflicts,
  subscribeExcavations,
  subscribeUtilities,
  updateConflictStatus,
  updateRiskConfig,
} from '@/firebase/undergroundUtilities'
import { exportConflictsToCsv, exportConflictsToPdf } from '@/utils/utilityConflictExport'

const EMPTY_UTILITY_FORM = {
  utilityCode: '',
  category: 'water',
  name: '',
  geometryType: 'LineString',
  estimatedDepthMeters: '',
  ownerDepartment: 'Water Supply',
  installationDate: '',
  maintenanceInfo: '',
  verificationStatus: 'estimated',
}

const EMPTY_EXCAVATION_FORM = {
  excavationCode: '',
  name: '',
  description: '',
  purpose: '',
  plannedDepthMeters: '',
  department: 'Public Works / Roads',
  contractor: '',
  plannedStartDate: '',
  expectedCompletionDate: '',
  status: 'proposed',
}

function buildGeoJson(type, coords) {
  if (type === 'Point') {
    return coords.length >= 1 ? { type: 'Point', coordinates: coords[0] } : null
  }
  if (type === 'LineString') {
    return coords.length >= 2 ? { type: 'LineString', coordinates: coords } : null
  }
  if (type === 'Polygon') {
    if (coords.length < 3) return null
    const ring = [...coords]
    const first = ring[0]
    const last = ring[ring.length - 1]
    if (first[0] !== last[0] || first[1] !== last[1]) {
      ring.push(first)
    }
    return { type: 'Polygon', coordinates: [ring] }
  }
  return null
}

export function AdminUtilityIntelligencePage() {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('conflicts')
  const [utilities, setUtilities] = useState([])
  const [excavations, setExcavations] = useState([])
  const [conflicts, setConflicts] = useState([])
  const [loading, setLoading] = useState(true)
  const [riskConfig, setRiskConfig] = useState(DEFAULT_RISK_CONFIG)
  const [savingConfig, setSavingConfig] = useState(false)

  // Filters
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [verificationFilter, setVerificationFilter] = useState('all')
  const [departmentFilter, setDepartmentFilter] = useState('all')
  const [riskFilter, setRiskFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  // Selection & Drawing
  const [selectedUtilityId, setSelectedUtilityId] = useState(null)
  const [selectedExcavationId, setSelectedExcavationId] = useState(null)
  const [selectedConflict, setSelectedConflict] = useState(null)
  const [conflictHistory, setConflictHistory] = useState([])
  const [drawMode, setDrawMode] = useState(null) // null | 'utility' | 'excavation'
  const [draftCoords, setDraftCoords] = useState([])

  // Forms
  const [utilityForm, setUtilityForm] = useState(EMPTY_UTILITY_FORM)
  const [excavationForm, setExcavationForm] = useState(EMPTY_EXCAVATION_FORM)
  const [investigationForm, setInvestigationForm] = useState({
    status: 'under_investigation',
    investigationNotes: '',
    mitigationActions: '',
    resolutionReason: '',
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let loaded = 0
    const markLoaded = () => {
      loaded += 1
      if (loaded >= 3) setLoading(false)
    }

    const unsubUtilities = subscribeUtilities(
      (data) => {
        setUtilities(data)
        markLoaded()
      },
      (err) => {
        console.error('Failed to load utilities:', err)
        toast.error('Failed to load underground utilities.')
        markLoaded()
      }
    )

    const unsubExcavations = subscribeExcavations(
      (data) => {
        setExcavations(data)
        markLoaded()
      },
      (err) => {
        console.error('Failed to load excavations:', err)
        toast.error('Failed to load excavation projects.')
        markLoaded()
      }
    )

    const unsubConflicts = subscribeConflicts(
      (data) => {
        setConflicts(data)
        markLoaded()
      },
      (err) => {
        console.error('Failed to load conflicts:', err)
        toast.error('Failed to load conflict records.')
        markLoaded()
      }
    )

    getRiskConfig()
      .then(setRiskConfig)
      .catch((err) => console.error('Failed to load risk config:', err))

    return () => {
      unsubUtilities()
      unsubExcavations()
      unsubConflicts()
    }
  }, [])

  useEffect(() => {
    if (!selectedConflict?.id) {
      setConflictHistory([])
      return
    }
    setInvestigationForm({
      status: selectedConflict.status || 'detected',
      investigationNotes: selectedConflict.investigationNotes || '',
      mitigationActions: selectedConflict.mitigationActions || '',
      resolutionReason: selectedConflict.resolutionReason || '',
    })
    return subscribeConflictHistory(
      selectedConflict.id,
      setConflictHistory,
      (err) => console.error('Failed to load conflict history:', err)
    )
  }, [selectedConflict?.id])

  const filteredUtilities = useMemo(() => {
    return utilities.filter((u) => {
      if (categoryFilter !== 'all' && u.category !== categoryFilter) return false
      if (verificationFilter !== 'all' && u.verificationStatus !== verificationFilter) return false
      if (departmentFilter !== 'all' && u.ownerDepartment !== departmentFilter) return false
      return true
    })
  }, [utilities, categoryFilter, verificationFilter, departmentFilter])

  const filteredConflicts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return conflicts.filter((c) => {
      if (riskFilter !== 'all' && c.riskLevel !== riskFilter) return false
      if (categoryFilter !== 'all' && c.utilityCategory !== categoryFilter) return false
      if (departmentFilter !== 'all' && c.department !== departmentFilter) return false
      if (statusFilter !== 'all' && c.status !== statusFilter) return false
      if (!q) return true
      return [
        c.excavationCode,
        c.excavationName,
        c.utilityCode,
        c.utilityName,
        c.department,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    })
  }, [conflicts, searchTerm, riskFilter, categoryFilter, departmentFilter, statusFilter])

  const kpis = useMemo(() => {
    const activeExcavations = excavations.filter(
      (e) => e.status === 'proposed' || e.status === 'approved' || e.status === 'in_progress'
    ).length
    const criticalHigh = conflicts.filter(
      (c) => c.riskLevel === 'critical' || c.riskLevel === 'high'
    ).length
    const awaiting = conflicts.filter(
      (c) => c.status === 'detected' || c.status === 'under_investigation'
    ).length
    const resolved = conflicts.filter(
      (c) => c.status === 'resolved' || c.status === 'cleared_after_inspection'
    ).length
    return {
      utilities: utilities.length,
      activeExcavations,
      totalConflicts: conflicts.length,
      criticalHigh,
      awaiting,
      resolved,
    }
  }, [utilities, excavations, conflicts])

  const handleMapClick = (lngLat) => {
    setDraftCoords((prev) => [...prev, lngLat])
  }

  const handleCreateUtility = async (e) => {
    e.preventDefault()
    const geometry = buildGeoJson(utilityForm.geometryType, draftCoords)
    if (!geometry) {
      toast.error(
        `Please draw a valid ${utilityForm.geometryType} on the map first.`
      )
      return
    }
    try {
      setSubmitting(true)
      await createUtility({ ...utilityForm, geometry }, user)
      toast.success('Underground utility registered.')
      setUtilityForm(EMPTY_UTILITY_FORM)
      setDraftCoords([])
      setDrawMode(null)
    } catch (err) {
      toast.error(err.message || 'Failed to register utility.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateExcavation = async (e) => {
    e.preventDefault()
    const geometry = buildGeoJson('Polygon', draftCoords)
    if (!geometry) {
      toast.error('Please click at least 3 points on the map to define the excavation zone.')
      return
    }
    try {
      setSubmitting(true)
      const { analysisResult } = await createExcavation({ ...excavationForm, geometry }, user)
      toast.success(
        `Excavation registered. Conflict check found ${analysisResult.detected} potential conflict(s).`
      )
      setExcavationForm(EMPTY_EXCAVATION_FORM)
      setDraftCoords([])
      setDrawMode(null)
      setActiveTab('conflicts')
    } catch (err) {
      toast.error(err.message || 'Failed to register excavation project.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleReAnalyze = async (exc) => {
    try {
      const result = await runConflictAnalysisForExcavation(exc, user)
      toast.success(
        `Analysis complete: ${result.detected} conflict(s) detected (${result.created} new, ${result.updated} updated).`
      )
    } catch (err) {
      toast.error(err.message || 'Failed to run spatial analysis.')
    }
  }

  const handleSaveInvestigation = async (e) => {
    e.preventDefault()
    if (!selectedConflict) return
    if (
      STATUSES_REQUIRING_REASON.has(investigationForm.status) &&
      !investigationForm.resolutionReason.trim()
    ) {
      toast.error('Please provide a written reason when clearing or dismissing a conflict.')
      return
    }
    try {
      setSubmitting(true)
      await updateConflictStatus(selectedConflict.id, investigationForm, user)
      toast.success('Conflict investigation updated.')
      setSelectedConflict((prev) =>
        prev ? { ...prev, ...investigationForm } : null
      )
    } catch (err) {
      toast.error(err.message || 'Failed to update conflict status.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveRiskConfig = async (e) => {
    e.preventDefault()
    try {
      setSavingConfig(true)
      await updateRiskConfig(riskConfig, user)
      toast.success('Risk classification thresholds updated.')
    } catch (err) {
      toast.error(err.message || 'Failed to save risk configuration.')
    } finally {
      setSavingConfig(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            Underground Utility Conflict Intelligence
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Proactive spatial conflict detection between proposed excavations and registered municipal utilities.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportConflictsToCsv(filteredConflicts)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportConflictsToPdf(filteredConflicts)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700"
          >
            <FileText className="h-4 w-4" />
            Export PDF
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Registered Utilities', value: kpis.utilities, color: 'text-sky-600' },
          { label: 'Active Excavations', value: kpis.activeExcavations, color: 'text-indigo-600' },
          { label: 'Total Conflicts', value: kpis.totalConflicts, color: 'text-gray-900 dark:text-white' },
          { label: 'Critical / High', value: kpis.criticalHigh, color: 'text-red-600' },
          { label: 'Awaiting Review', value: kpis.awaiting, color: 'text-amber-600' },
          { label: 'Resolved / Cleared', value: kpis.resolved, color: 'text-emerald-600' },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
          >
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{item.label}</p>
            <p className={`mt-1 text-2xl font-bold ${item.color}`}>
              {loading ? '—' : item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>{CONFLICT_DISCLAIMER}</p>
      </div>

      {/* Map Filters & Interactive Map */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by utility category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          >
            <option value="all">All Categories</option>
            {UTILITY_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <select
            aria-label="Filter by verification status"
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          >
            <option value="all">All Verification</option>
            {VERIFICATION_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <select
            aria-label="Filter by department"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          >
            <option value="all">All Departments</option>
            {MUNICIPAL_DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          {drawMode && (
            <div className="ml-auto flex items-center gap-2">
              <span className="text-xs font-medium text-blue-700 dark:text-blue-300">
                Drawing {drawMode} ({draftCoords.length} pts)
              </span>
              <button
                type="button"
                onClick={() => setDraftCoords((prev) => prev.slice(0, -1))}
                className="rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-100 dark:border-gray-700"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftCoords([])
                  setDrawMode(null)
                }}
                className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <UndergroundUtilityMap
          utilities={filteredUtilities}
          excavations={excavations}
          conflicts={filteredConflicts}
          selectedUtilityId={selectedUtilityId}
          selectedExcavationId={selectedExcavationId}
          onSelectUtility={(u) => setSelectedUtilityId(u.id)}
          onSelectExcavation={(ex) => setSelectedExcavationId(ex.id)}
          onSelectConflict={(c) => {
            setSelectedConflict(c)
            setActiveTab('conflicts')
          }}
          drawMode={Boolean(drawMode)}
          draftCoords={draftCoords}
          onMapClick={handleMapClick}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-800">
        {[
          { id: 'conflicts', label: `Conflicts (${conflicts.length})`, icon: ShieldAlert },
          { id: 'utilities', label: `Utilities (${utilities.length})`, icon: Layers },
          { id: 'excavations', label: `Excavations (${excavations.length})`, icon: Wrench },
          { id: 'settings', label: 'Risk Settings', icon: Settings2 },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'border-primary-600 text-primary-600 dark:border-primary-400 dark:text-primary-400'
                : 'border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab: Conflicts */}
      {activeTab === 'conflicts' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search excavation, utility, or department..."
                  className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                />
              </div>
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              >
                <option value="all">All Risk Levels</option>
                {RISK_LEVELS.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              >
                <option value="all">All Statuses</option>
                {CONFLICT_STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
              <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
                <thead className="bg-gray-50 dark:bg-gray-800/60">
                  <tr>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Excavation / Utility</th>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Risk</th>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Proximity</th>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredConflicts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-500">
                        No conflicts found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredConflicts.map((c) => {
                      const risk = RISK_LEVEL_MAP[c.riskLevel] || RISK_LEVEL_MAP.needs_review
                      const status = CONFLICT_STATUS_MAP[c.status] || CONFLICT_STATUS_MAP.detected
                      return (
                        <tr
                          key={c.id}
                          onClick={() => {
                            setSelectedConflict(c)
                            setSelectedUtilityId(c.utilityId)
                            setSelectedExcavationId(c.excavationId)
                          }}
                          className={`cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50 ${
                            selectedConflict?.id === c.id ? 'bg-primary-50/60 dark:bg-primary-950/30' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium text-gray-900 dark:text-white">{c.excavationName}</p>
                            <p className="text-xs text-gray-500">
                              vs {c.utilityName} ({c.utilityCode})
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${risk.badgeClass}`}>
                              {risk.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-300">
                            {c.intersects
                              ? 'Direct overlap'
                              : c.distanceMeters != null
                                ? `${c.distanceMeters} m`
                                : 'Unavailable'}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${status.badgeClass}`}>
                              {status.label}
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

          {/* Conflict Investigation Panel */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            {!selectedConflict ? (
              <p className="py-12 text-center text-sm text-gray-500">
                Select a conflict record to inspect detection reasons, update investigation status, and view audit history.
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">
                    {selectedConflict.excavationCode} vs {selectedConflict.utilityCode}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {selectedConflict.utilityName} &bull; {selectedConflict.department}
                  </p>
                </div>

                <div className="rounded-lg bg-gray-50 p-3 text-xs dark:bg-gray-800">
                  <p className="mb-1.5 font-semibold text-gray-700 dark:text-gray-200">Detection Reasons:</p>
                  <ul className="list-disc space-y-1 pl-4 text-gray-600 dark:text-gray-300">
                    {(selectedConflict.reasons || []).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>

                <form onSubmit={handleSaveInvestigation} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                      Status
                    </label>
                    <select
                      value={investigationForm.status}
                      onChange={(e) => setInvestigationForm((f) => ({ ...f, status: e.target.value }))}
                      className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    >
                      {CONFLICT_STATUSES.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                      Investigation Notes
                    </label>
                    <textarea
                      rows={2}
                      value={investigationForm.investigationNotes}
                      onChange={(e) =>
                        setInvestigationForm((f) => ({ ...f, investigationNotes: e.target.value }))
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                      Mitigation Actions
                    </label>
                    <textarea
                      rows={2}
                      value={investigationForm.mitigationActions}
                      onChange={(e) =>
                        setInvestigationForm((f) => ({ ...f, mitigationActions: e.target.value }))
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    />
                  </div>

                  {STATUSES_REQUIRING_REASON.has(investigationForm.status) && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-red-700 dark:text-red-300">
                        Required Explanation (Clear / Dismiss)
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={investigationForm.resolutionReason}
                        onChange={(e) =>
                          setInvestigationForm((f) => ({ ...f, resolutionReason: e.target.value }))
                        }
                        className="w-full rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-sm dark:border-red-800 dark:bg-gray-800 dark:text-white"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
                  >
                    {submitting ? 'Saving...' : 'Update Investigation'}
                  </button>
                </form>

                {/* Audit History */}
                <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
                  <p className="mb-2 text-xs font-semibold text-gray-700 dark:text-gray-200">
                    Audit History ({conflictHistory.length})
                  </p>
                  <div className="max-h-40 space-y-2 overflow-y-auto text-xs">
                    {conflictHistory.map((h) => (
                      <div key={h.id} className="rounded border border-gray-100 p-2 dark:border-gray-800">
                        <p className="font-medium text-gray-800 dark:text-gray-200">
                          {h.actorName} &bull; {h.toStatus?.replaceAll('_', ' ')}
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
      )}

      {/* Tab: Utilities */}
      {activeTab === 'utilities' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <form
            onSubmit={handleCreateUtility}
            className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
          >
            <h3 className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
              <Plus className="h-4 w-4" /> Register Underground Utility
            </h3>
            <input
              type="text"
              required
              placeholder="Utility name or reference"
              value={utilityForm.name}
              onChange={(e) => setUtilityForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={utilityForm.category}
                onChange={(e) => setUtilityForm((f) => ({ ...f, category: e.target.value }))}
                className="rounded-lg border border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                {UTILITY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <select
                value={utilityForm.geometryType}
                onChange={(e) => {
                  setUtilityForm((f) => ({ ...f, geometryType: e.target.value }))
                  setDraftCoords([])
                }}
                className="rounded-lg border border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                <option value="Point">Point</option>
                <option value="LineString">Line / Pipeline</option>
                <option value="Polygon">Zone / Polygon</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="Depth (m, optional)"
                value={utilityForm.estimatedDepthMeters}
                onChange={(e) =>
                  setUtilityForm((f) => ({ ...f, estimatedDepthMeters: e.target.value }))
                }
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
              <select
                value={utilityForm.verificationStatus}
                onChange={(e) =>
                  setUtilityForm((f) => ({ ...f, verificationStatus: e.target.value }))
                }
                className="rounded-lg border border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                {VERIFICATION_STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
            <select
              value={utilityForm.ownerDepartment}
              onChange={(e) => setUtilityForm((f) => ({ ...f, ownerDepartment: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            >
              {MUNICIPAL_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <textarea
              rows={2}
              placeholder="Maintenance notes (optional)"
              value={utilityForm.maintenanceInfo}
              onChange={(e) => setUtilityForm((f) => ({ ...f, maintenanceInfo: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                setDrawMode('utility')
                setDraftCoords([])
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
            >
              <MapPin className="h-4 w-4" />
              Draw {utilityForm.geometryType} on Map ({draftCoords.length} pts)
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              Save Utility Record
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white lg:col-span-2 dark:border-gray-800 dark:bg-gray-900">
            <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-800/60">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Utility</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Category</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Depth</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Verification</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredUtilities.map((u) => {
                  const cat = UTILITY_CATEGORY_MAP[u.category] || UTILITY_CATEGORY_MAP.other
                  const ver = VERIFICATION_STATUS_MAP[u.verificationStatus] || VERIFICATION_STATUS_MAP.unverified
                  return (
                    <tr key={u.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-900 dark:text-white">{u.name}</p>
                        <p className="text-xs text-gray-500">{u.utilityCode} &bull; {u.ownerDepartment}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">{cat.label}</td>
                      <td className="px-4 py-3 text-xs">
                        {u.estimatedDepthMeters != null ? `${u.estimatedDepthMeters} m` : 'Unknown'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ver.badgeClass}`}>
                          {ver.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm(`Delete utility ${u.name}?`)) {
                              await deleteUtility(u.id)
                              toast.success('Utility deleted.')
                            }
                          }}
                          className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Excavations */}
      {activeTab === 'excavations' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <form
            onSubmit={handleCreateExcavation}
            className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
          >
            <h3 className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
              <Plus className="h-4 w-4" /> Register Excavation Project
            </h3>
            <input
              type="text"
              required
              placeholder="Project name"
              value={excavationForm.name}
              onChange={(e) => setExcavationForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <textarea
              rows={2}
              placeholder="Description & purpose"
              value={excavationForm.description}
              onChange={(e) => setExcavationForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="Planned depth (m)"
                value={excavationForm.plannedDepthMeters}
                onChange={(e) =>
                  setExcavationForm((f) => ({ ...f, plannedDepthMeters: e.target.value }))
                }
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
              <select
                value={excavationForm.status}
                onChange={(e) => setExcavationForm((f) => ({ ...f, status: e.target.value }))}
                className="rounded-lg border border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                {EXCAVATION_STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
            <select
              value={excavationForm.department}
              onChange={(e) => setExcavationForm((f) => ({ ...f, department: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            >
              {MUNICIPAL_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setDrawMode('excavation')
                setDraftCoords([])
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
            >
              <MapPin className="h-4 w-4" />
              Draw Excavation Zone ({draftCoords.length} pts)
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              Register &amp; Detect Conflicts
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white lg:col-span-2 dark:border-gray-800 dark:bg-gray-900">
            <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-800/60">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Project</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Depth</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Status</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {excavations.map((ex) => (
                  <tr key={ex.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900 dark:text-white">{ex.name}</p>
                      <p className="text-xs text-gray-500">{ex.excavationCode} &bull; {ex.department}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {ex.plannedDepthMeters != null ? `${ex.plannedDepthMeters} m` : 'Unknown'}
                    </td>
                    <td className="px-4 py-3 text-xs capitalize">{ex.status?.replaceAll('_', ' ')}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Re-run spatial conflict analysis"
                          onClick={() => handleReAnalyze(ex)}
                          className="rounded p-1 text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-950/30"
                        >
                          <RefreshCw className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm(`Delete excavation ${ex.name}?`)) {
                              await deleteExcavation(ex.id)
                              toast.success('Excavation deleted.')
                            }
                          }}
                          className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Risk Settings */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveRiskConfig}
          className="max-w-xl space-y-4 rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900"
        >
          <h3 className="font-semibold text-gray-900 dark:text-white">
            Configurable Risk Classification Thresholds
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Default Safety Buffer (m)
              <input
                type="number"
                step="0.5"
                min="0"
                value={riskConfig.safetyBufferMeters}
                onChange={(e) =>
                  setRiskConfig((c) => ({ ...c, safetyBufferMeters: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              High Proximity Distance (m)
              <input
                type="number"
                step="0.5"
                min="0"
                value={riskConfig.highProximityMeters}
                onChange={(e) =>
                  setRiskConfig((c) => ({ ...c, highProximityMeters: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Depth Clearance Margin (m)
              <input
                type="number"
                step="0.1"
                min="0"
                value={riskConfig.depthClearanceMarginMeters}
                onChange={(e) =>
                  setRiskConfig((c) => ({
                    ...c,
                    depthClearanceMarginMeters: Number(e.target.value),
                  }))
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Low Proximity Radius (m)
              <input
                type="number"
                step="1"
                min="0"
                value={riskConfig.lowProximityMeters}
                onChange={(e) =>
                  setRiskConfig((c) => ({ ...c, lowProximityMeters: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={savingConfig}
            className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
          >
            {savingConfig ? 'Saving...' : 'Save Risk Configuration'}
          </button>
        </form>
      )}
    </div>
  )
}
