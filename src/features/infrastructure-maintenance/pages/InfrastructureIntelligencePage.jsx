import { useState, useEffect, useMemo } from 'react'
import { toast } from 'react-hot-toast'
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Activity,
  AlertTriangle,
  Download,
  Map as MapIcon,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Wrench,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { toCsv, downloadCsv, formatDateStamp } from '@/utils/csv'
import {
  MAINTENANCE_DISCLAIMER,
  RECOMMENDATION_STATUSES,
  RECOMMENDATION_STATUS_MAP,
  RISK_LEVEL_MAP,
  RISK_THRESHOLDS,
} from '../config'
import { generateAssessmentsAndRecommendations } from '../utils/riskEngine'
import {
  fetchAssessmentHistory,
  fetchComplaintsForRiskAnalysis,
  fetchRecommendationHistory,
  persistRiskReassessment,
  updateRecommendationStatus,
} from '../services/maintenanceService'

export function InfrastructureIntelligencePage() {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('assessments')
  const [complaints, setComplaints] = useState([])
  const [analysis, setAnalysis] = useState({ assessments: [], recommendations: [] })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [categoryFilter, setCategoryFilter] = useState('all')
  const [riskFilter, setRiskFilter] = useState('all')
  const [departmentFilter, setDepartmentFilter] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedAssessment, setSelectedAssessment] = useState(null)
  const [assessmentHistory, setAssessmentHistory] = useState([])
  const [selectedRec, setSelectedRec] = useState(null)
  const [recHistory, setRecHistory] = useState([])
  const [recForm, setRecForm] = useState({ status: 'under_review', notes: '', departmentId: '' })

  useEffect(() => {
    let active = true
    fetchComplaintsForRiskAnalysis()
      .then((data) => {
        if (!active) return
        setComplaints(data)
        setAnalysis(generateAssessmentsAndRecommendations(data))
      })
      .catch((err) => {
        console.error('Failed to load complaints for risk analysis:', err)
        toast.error('Failed to load complaint data.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const categories = useMemo(() => {
    const s = new Set(analysis.assessments.map((a) => a.category))
    return [...s].sort()
  }, [analysis.assessments])

  const departments = useMemo(() => {
    const s = new Set(analysis.assessments.map((a) => a.departmentId).filter(Boolean))
    return [...s].sort()
  }, [analysis.assessments])

  const filteredAssessments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return analysis.assessments.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false
      if (riskFilter !== 'all' && a.riskLevel !== riskFilter) return false
      if (departmentFilter !== 'all' && a.departmentId !== departmentFilter) return false
      if (!q) return true
      return [a.category, a.departmentId, a.riskLevel]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [analysis.assessments, categoryFilter, riskFilter, departmentFilter, searchTerm])

  useEffect(() => {
    if (!selectedAssessment?.id) {
      setAssessmentHistory([])
      return
    }
    fetchAssessmentHistory(selectedAssessment.id)
      .then(setAssessmentHistory)
      .catch(() => setAssessmentHistory([]))
  }, [selectedAssessment?.id])

  useEffect(() => {
    if (!selectedRec?.id) {
      setRecHistory([])
      return
    }
    fetchRecommendationHistory(selectedRec.id)
      .then(setRecHistory)
      .catch(() => setRecHistory([]))
  }, [selectedRec?.id])

  const handleExportCsv = () => {
    const headers = [
      'Assessment ID',
      'Category',
      'Department',
      'Latitude',
      'Longitude',
      'Complaints',
      'Risk Score',
      'Risk Level',
      'Data Completeness',
      'Contributing Factors',
    ]
    const rows = filteredAssessments.map((a) => [
      a.id,
      a.category,
      a.departmentId,
      a.location.latitude,
      a.location.longitude,
      a.complaintCount,
      a.riskScore,
      a.riskLevel,
      `${Math.round(a.dataCompleteness * 100)}%`,
      a.contributingFactors.join(' | '),
    ])
    downloadCsv(`infrastructure-risk-${formatDateStamp()}.csv`, toCsv([headers, ...rows]))
  }

  const kpis = useMemo(() => {
    const critical = analysis.assessments.filter((a) => a.riskLevel === 'CRITICAL').length
    const high = analysis.assessments.filter((a) => a.riskLevel === 'HIGH').length
    const moderate = analysis.assessments.filter((a) => a.riskLevel === 'MODERATE').length
    const recurring = analysis.assessments.filter((a) => a.complaintCount >= 2).length
    const pendingRecs = analysis.recommendations.filter(
      (r) => r.status === 'generated' || r.status === 'under_review'
    ).length
    const completedRecs = analysis.recommendations.filter((r) => r.status === 'completed').length
    return {
      total: analysis.assessments.length,
      critical,
      high,
      moderate,
      recurring,
      pendingRecs,
      completedRecs,
    }
  }, [analysis])

  const handleReassess = async () => {
    try {
      setSaving(true)
      const result = generateAssessmentsAndRecommendations(complaints)
      setAnalysis(result)
      await persistRiskReassessment(result, user)
      toast.success(
        `Reassessment saved: ${result.assessments.length} location(s), ${result.recommendations.length} recommendation(s).`
      )
    } catch (err) {
      toast.error(err.message || 'Failed to save reassessment.')
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateRec = async (e) => {
    e.preventDefault()
    if (!selectedRec) return
    try {
      await updateRecommendationStatus(selectedRec.id, recForm, user)
      toast.success('Maintenance recommendation updated.')
      setAnalysis((prev) => ({
        ...prev,
        recommendations: prev.recommendations.map((r) =>
          r.id === selectedRec.id ? { ...r, status: recForm.status } : r
        ),
      }))
      setSelectedRec((prev) => (prev ? { ...prev, status: recForm.status } : null))
    } catch (err) {
      toast.error(err.message || 'Failed to update recommendation.')
    }
  }

  const mapCenter = useMemo(() => {
    const first = filteredAssessments[0]?.location
    return first ? [first.latitude, first.longitude] : [28.6139, 77.209]
  }, [filteredAssessments])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            <Activity className="h-6 w-6 text-primary-600" />
            Predictive Infrastructure Maintenance
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Explainable risk scoring, recurring failure hotspots, and preventive maintenance lifecycle management.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleReassess}
            disabled={saving || loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${saving ? 'animate-spin' : ''}`} />
            {saving ? 'Saving...' : 'Run Reassessment & Save'}
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>{MAINTENANCE_DISCLAIMER}</p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Locations Assessed', value: kpis.total, color: 'text-gray-900 dark:text-white' },
          { label: 'Critical Risk', value: kpis.critical, color: 'text-red-600' },
          { label: 'High Risk', value: kpis.high, color: 'text-orange-600' },
          { label: 'Moderate Risk', value: kpis.moderate, color: 'text-amber-600' },
          { label: 'Recurring Groups', value: kpis.recurring, color: 'text-sky-600' },
          { label: 'Pending Recs', value: kpis.pendingRecs, color: 'text-violet-600' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <p className="text-xs font-medium text-gray-500">{kpi.label}</p>
            <p className={`mt-1 text-2xl font-bold ${kpi.color}`}>{loading ? '—' : kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 max-w-xs">
          <Search className="absolute left-3 top-2 h-4 w-4 text-gray-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search category or department..."
            className="w-full rounded-lg border border-gray-300 bg-white py-1.5 pl-9 pr-3 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        >
          <option value="all">All Risk Levels</option>
          {RISK_THRESHOLDS.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-800" role="tablist">
        {[
          { id: 'assessments', label: `Risk Assessments (${filteredAssessments.length})`, icon: Activity },
          { id: 'recommendations', label: `Recommendations (${analysis.recommendations.length})`, icon: Wrench },
          { id: 'map', label: 'Risk Hotspot Map', icon: MapIcon },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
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

      {/* Tab: Risk Assessments */}
      {activeTab === 'assessments' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white lg:col-span-2 dark:border-gray-800 dark:bg-gray-900">
            <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-800/60">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Category / Location</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">Complaints</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">Risk Score</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredAssessments.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-500">
                      No risk assessments match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredAssessments.map((a) => {
                    const risk = RISK_LEVEL_MAP[a.riskLevel] || RISK_LEVEL_MAP.LOW
                    return (
                      <tr
                        key={a.id}
                        onClick={() => setSelectedAssessment(a)}
                        className={`cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/40 ${
                          selectedAssessment?.id === a.id ? 'bg-primary-50/60 dark:bg-primary-950/30' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900 dark:text-white">{a.category}</p>
                          <p className="text-xs text-gray-500">
                            {a.location.latitude.toFixed(4)}, {a.location.longitude.toFixed(4)} &bull; {a.departmentId}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right">{a.complaintCount}</td>
                        <td className="px-4 py-3 text-right font-bold">{a.riskScore}/100</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${risk.badgeClass}`}>
                            {risk.label}
                          </span>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            {!selectedAssessment ? (
              <p className="py-12 text-center text-sm text-gray-500">
                Select an assessment to inspect factor breakdown and missing data indicators.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                  {selectedAssessment.category} — {selectedAssessment.riskScore}/100
                </h3>
                <div>
                  <p className="font-semibold text-gray-700 dark:text-gray-200">Contributing Factors:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-gray-600 dark:text-gray-300">
                    {selectedAssessment.contributingFactors.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-gray-700 dark:text-gray-200">Factor Scores:</p>
                  <div className="mt-1 space-y-1">
                    {Object.entries(selectedAssessment.factorScores).map(([k, v]) => (
                      <div key={k} className="flex justify-between">
                        <span className="text-gray-600 dark:text-gray-400">{k}</span>
                        <span className="font-medium">{v}/100</span>
                      </div>
                    ))}
                  </div>
                </div>
                {selectedAssessment.missingFactors.length > 0 && (
                  <p className="text-amber-700 dark:text-amber-300">
                    Unavailable factors (excluded from score): {selectedAssessment.missingFactors.join(', ')}
                  </p>
                )}
                <p className="text-gray-500">
                  Data completeness: {Math.round(selectedAssessment.dataCompleteness * 100)}%
                </p>

                {/* Risk History & Trend */}
                <div className="border-t border-gray-200 pt-2 dark:border-gray-800">
                  <p className="font-semibold text-gray-700 dark:text-gray-200">
                    Historical Risk Trend ({assessmentHistory.length})
                  </p>
                  {assessmentHistory.length === 0 ? (
                    <p className="mt-1 text-gray-500">
                      Save a reassessment to start tracking score changes over time.
                    </p>
                  ) : (
                    <div className="mt-1.5 space-y-1">
                      {assessmentHistory.slice(0, 5).map((h, i) => {
                        const prev = assessmentHistory[i + 1]
                        const delta = prev ? h.riskScore - prev.riskScore : 0
                        return (
                          <div key={h.id} className="flex items-center justify-between rounded bg-gray-50 px-2 py-1 dark:bg-gray-800/60">
                            <span className="font-medium">{h.riskScore}/100 ({h.riskLevel})</span>
                            {prev && (
                              <span className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${delta > 0 ? 'text-red-600' : delta < 0 ? 'text-emerald-600' : 'text-gray-500'}`}>
                                {delta > 0 ? <TrendingUp className="h-3 w-3" /> : delta < 0 ? <TrendingDown className="h-3 w-3" /> : null}
                                {delta > 0 ? `+${delta}` : delta}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Maintenance Recommendations */}
      {activeTab === 'recommendations' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {analysis.recommendations.length === 0 ? (
              <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
                No preventive maintenance recommendations triggered yet.
              </div>
            ) : (
              analysis.recommendations.map((rec) => {
                const st = RECOMMENDATION_STATUS_MAP[rec.status] || RECOMMENDATION_STATUS_MAP.generated
                return (
                  <article
                    key={rec.id}
                    onClick={() => {
                      setSelectedRec(rec)
                      setRecForm({ status: rec.status, notes: '' })
                    }}
                    className={`cursor-pointer rounded-xl border p-4 transition ${
                      selectedRec?.id === rec.id
                        ? 'border-primary-500 bg-primary-50/40 dark:bg-primary-950/20'
                        : 'border-gray-200 bg-white hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-gray-900 dark:text-white">{rec.suggestedAction}</h3>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${st.badgeClass}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {rec.category} &bull; Risk {rec.riskScore}/100 ({rec.riskLevel}) &bull; {rec.departmentId}
                    </p>
                    <p className="mt-2 text-xs text-gray-700 dark:text-gray-300">{rec.explanation}</p>
                  </article>
                )
              })
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            {!selectedRec ? (
              <p className="py-12 text-center text-sm text-gray-500">
                Select a maintenance recommendation to update its lifecycle status.
              </p>
            ) : (
              <form onSubmit={handleUpdateRec} className="space-y-3">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                  {selectedRec.suggestedAction}
                </h3>
                <select
                  value={recForm.status}
                  onChange={(e) => setRecForm((f) => ({ ...f, status: e.target.value }))}
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                >
                  {RECOMMENDATION_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  placeholder="Inspection or completion notes"
                  value={recForm.notes}
                  onChange={(e) => setRecForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700"
                >
                  Update Recommendation
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Tab: Hotspot Map */}
      {activeTab === 'map' && (
        <div className="h-[440px] w-full overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
          <MapContainer center={mapCenter} zoom={12} scrollWheelZoom className="h-full w-full z-0">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {filteredAssessments.map((a) => {
              const risk = RISK_LEVEL_MAP[a.riskLevel] || RISK_LEVEL_MAP.LOW
              return (
                <CircleMarker
                  key={a.id}
                  center={[a.location.latitude, a.location.longitude]}
                  radius={Math.max(8, Math.min(20, a.complaintCount * 4 + 6))}
                  pathOptions={{
                    color: '#ffffff',
                    weight: 2,
                    fillColor: risk.color,
                    fillOpacity: 0.78,
                  }}
                >
                  <Popup>
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-gray-900">{a.category}</p>
                      <p>Risk: {a.riskScore}/100 ({risk.label})</p>
                      <p>Complaints: {a.complaintCount}</p>
                      <p className="text-gray-600">{a.contributingFactors[0]}</p>
                    </div>
                  </Popup>
                </CircleMarker>
              )
            })}
          </MapContainer>
        </div>
      )}
    </div>
  )
}
