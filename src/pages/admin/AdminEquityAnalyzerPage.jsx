import { useState, useEffect, useMemo } from 'react'
import { toast } from 'react-hot-toast'
import { MapContainer, TileLayer, Polygon, Popup } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileText,
  Map as MapIcon,
  Scale,
  Settings2,
  ShieldAlert,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { WARD_BOUNDARIES_GEOJSON } from '@/utils/wardBoundaries'
import {
  DEFAULT_EQUITY_WEIGHTS,
  DEFAULT_UNDERSERVED_THRESHOLDS,
  EQUITY_DISCLAIMER,
  EQUITY_TIME_WINDOWS,
} from '@/config/equityAnalyzer'
import { runEquityAnalysis } from '@/utils/equityAnalyzerEngine'
import {
  fetchComplaintsForEquityAnalysis,
  getEquityConfig,
  saveEquityConfig,
} from '@/firebase/equityAnalyzer'
import { exportEquityReportCsv, exportEquityReportPdf } from '@/utils/equityReportExport'

function getScoreColor(score, isFlagged) {
  if (score === null || score === undefined) return '#94a3b8'
  if (isFlagged || score < 55) return '#dc2626'
  if (score < 75) return '#d97706'
  return '#059669'
}

export function AdminEquityAnalyzerPage() {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('comparison')
  const [complaints, setComplaints] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const [timeWindow, setTimeWindow] = useState('90')
  const [department, setDepartment] = useState('all')
  const [weights, setWeights] = useState(DEFAULT_EQUITY_WEIGHTS)
  const [thresholds, setThresholds] = useState(DEFAULT_UNDERSERVED_THRESHOLDS)
  const [savingConfig, setSavingConfig] = useState(false)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        setLoading(true)
        const [issuesData, configData] = await Promise.all([
          fetchComplaintsForEquityAnalysis(),
          getEquityConfig(),
        ])
        if (!active) return
        setComplaints(issuesData)
        setWeights(configData.weights)
        setThresholds(configData.thresholds)
      } catch (err) {
        console.error('Failed to load equity analyzer data:', err)
        if (active) setError(err.message || 'Failed to load equity analysis data.')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [])

  const departments = useMemo(() => {
    const set = new Set()
    complaints.forEach((c) => {
      const d = c.department || c.assignedDepartment
      if (d) set.add(d)
    })
    return [...set].sort()
  }, [complaints])

  const selectedWindow = useMemo(
    () => EQUITY_TIME_WINDOWS.find((w) => w.id === timeWindow) || EQUITY_TIME_WINDOWS[1],
    [timeWindow]
  )

  const analysis = useMemo(() => {
    return runEquityAnalysis(complaints, {
      timeWindowDays: selectedWindow.days,
      department,
      weights,
      thresholds,
    })
  }, [complaints, selectedWindow.days, department, weights, thresholds])

  const wardById = useMemo(
    () => new Map(analysis.wards.map((w) => [w.wardId, w])),
    [analysis.wards]
  )

  const handleSaveConfig = async (e) => {
    e.preventDefault()
    try {
      setSavingConfig(true)
      await saveEquityConfig({ weights, thresholds }, user)
      toast.success('Equity scorecard weights and thresholds saved.')
    } catch (err) {
      toast.error(err.message || 'Failed to save configuration.')
    } finally {
      setSavingConfig(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            <Scale className="h-6 w-6 text-primary-600" />
            Civic Service Equity Analyzer
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Ward-level service distribution intelligence, SLA equity scorecard, and underserved-area detection.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportEquityReportCsv(analysis.wards, selectedWindow.label)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          >
            <Download className="h-4 w-4" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportEquityReportPdf(analysis.wards, selectedWindow.label)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700"
          >
            <FileText className="h-4 w-4" />
            PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Select analysis time window"
          value={timeWindow}
          onChange={(e) => setTimeWindow(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        >
          {EQUITY_TIME_WINDOWS.map((w) => (
            <option key={w.id} value={w.id}>{w.label}</option>
          ))}
        </select>
        <select
          aria-label="Filter by department"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        {analysis.summary.unassignedCount > 0 && (
          <span className="text-xs text-amber-700 dark:text-amber-300">
            {analysis.summary.unassignedCount} record(s) without valid ward coordinates excluded from ward totals.
          </span>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>{EQUITY_DISCLAIMER}</p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Wards Analyzed', value: `${analysis.summary.wardsWithData}/${analysis.summary.totalWards}`, color: 'text-sky-600' },
          { label: 'Total Complaints', value: analysis.summary.totalComplaints, color: 'text-gray-900 dark:text-white' },
          { label: 'Resolution Rate', value: analysis.summary.overallResolutionRate != null ? `${analysis.summary.overallResolutionRate}%` : '—', color: 'text-emerald-600' },
          { label: 'Avg Resolution', value: analysis.summary.overallAvgResolutionHours != null ? `${analysis.summary.overallAvgResolutionHours}h` : '—', color: 'text-indigo-600' },
          { label: 'Unresolved / Overdue', value: `${analysis.summary.totalUnresolved} / ${analysis.summary.totalOverdue}`, color: 'text-orange-600' },
          { label: 'Flagged Wards', value: analysis.summary.flaggedWards, color: 'text-red-600' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{kpi.label}</p>
            <p className={`mt-1 text-xl font-bold ${kpi.color}`}>{loading ? '—' : kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-800" role="tablist">
        {[
          { id: 'comparison', label: 'Ward Scorecard & Comparison', icon: BarChart3 },
          { id: 'recommendations', label: `Underserved & Recommendations (${analysis.recommendations.length})`, icon: ShieldAlert },
          { id: 'map', label: 'Equity Map', icon: MapIcon },
          { id: 'settings', label: 'Weights & Thresholds', icon: Settings2 },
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

      {/* Tab: Ward Comparison Table */}
      {activeTab === 'comparison' && (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
            <thead className="bg-gray-50 dark:bg-gray-800/60">
              <tr>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Ward</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">Complaints</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">Resolution %</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">SLA %</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">Backlog %</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">Avg Hrs</th>
                <th className="px-4 py-2.5 text-center text-xs font-semibold text-gray-600 dark:text-gray-300">Equity Score</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Assessment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {analysis.wards.map((w) => (
                <tr key={w.wardId} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900 dark:text-white">{w.wardId}</p>
                    <p className="text-xs text-gray-500">{w.wardName}</p>
                  </td>
                  <td className="px-4 py-3 text-right">{w.totalComplaints}</td>
                  <td className="px-4 py-3 text-right">{w.resolutionRate != null ? `${w.resolutionRate}%` : '—'}</td>
                  <td className="px-4 py-3 text-right">{w.slaCompliance != null ? `${w.slaCompliance}%` : '—'}</td>
                  <td className="px-4 py-3 text-right">{w.backlogRate != null ? `${w.backlogRate}%` : '—'}</td>
                  <td className="px-4 py-3 text-right">{w.avgResolutionHours != null ? `${w.avgResolutionHours}h` : '—'}</td>
                  <td className="px-4 py-3 text-center font-bold">
                    {w.scorecard.score != null ? (
                      <span style={{ color: getScoreColor(w.scorecard.score, w.underserved.isFlagged) }}>
                        {w.scorecard.score}/100
                      </span>
                    ) : (
                      <span className="text-xs font-normal text-gray-400">N/A</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 font-medium ${
                        w.underserved.isFlagged
                          ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                          : w.underserved.status === 'insufficient_data'
                            ? 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                      }`}
                    >
                      {w.underserved.isFlagged
                        ? 'Needs Attention'
                        : w.underserved.status === 'insufficient_data'
                          ? 'Insufficient Data'
                          : 'Adequate'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: Recommendations */}
      {activeTab === 'recommendations' && (
        <div className="space-y-3">
          {analysis.recommendations.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
              No wards currently meet the multi-indicator threshold for underserved-area flagging in this period.
            </div>
          ) : (
            analysis.recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-gray-900 dark:text-white">
                    {rec.wardId}: {rec.issue}
                  </h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium uppercase ${
                      rec.priority === 'high'
                        ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                    }`}
                  >
                    {rec.priority} priority
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-500">Department: {rec.department} &bull; {rec.wardName}</p>
                <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">{rec.reason}</p>
                <p className="mt-2 text-xs font-medium text-primary-700 dark:text-primary-400">
                  Suggested action: {rec.recommendedAction}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Interactive Equity Map */}
      {activeTab === 'map' && (
        <div className="space-y-3">
          <div className="h-[460px] w-full overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
            <MapContainer center={[28.6139, 77.209]} zoom={12} scrollWheelZoom className="h-full w-full z-0">
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {WARD_BOUNDARIES_GEOJSON.features.map((feature) => {
                const wardId = feature.properties.wardId
                const data = wardById.get(wardId)
                const color = getScoreColor(data?.scorecard?.score, data?.underserved?.isFlagged)
                const ring = feature.geometry.coordinates[0].map(([lng, lat]) => [lat, lng])
                return (
                  <Polygon
                    key={wardId}
                    positions={ring}
                    pathOptions={{ color, fillColor: color, fillOpacity: 0.35, weight: 2 }}
                  >
                    <Popup>
                      <div className="space-y-1 text-xs">
                        <p className="font-semibold text-gray-900">{wardId} — {feature.properties.wardName}</p>
                        <p>Equity Score: {data?.scorecard?.score != null ? `${data.scorecard.score}/100` : 'Insufficient Data'}</p>
                        <p>Complaints: {data?.totalComplaints ?? 0} | Backlog: {data?.backlogRate ?? 'N/A'}%</p>
                        <p>SLA Compliance: {data?.slaCompliance ?? 'N/A'}%</p>
                        <p className="text-gray-600">{data?.underserved?.explanation}</p>
                      </div>
                    </Popup>
                  </Polygon>
                )
              })}
            </MapContainer>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600 dark:text-gray-400">
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-600" /> Adequate (75–100)</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-600" /> Moderate (55–74)</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-600" /> Flagged / Low (&lt;55)</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-slate-400" /> Insufficient Data</span>
          </div>
        </div>
      )}

      {/* Tab: Weights & Thresholds */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveConfig}
          className="max-w-2xl space-y-4 rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900"
        >
          <h2 className="font-semibold text-gray-900 dark:text-white">Scorecard Weights &amp; Detection Thresholds</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {Object.entries(weights).map(([key, val]) => (
              <label key={key} className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
                Weight: {key}
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={val}
                  onChange={(e) => setWeights((w) => ({ ...w, [key]: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </label>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-gray-100 pt-4 dark:border-gray-800">
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Min Complaints Before Flagging
              <input
                type="number"
                min="1"
                value={thresholds.minComplaintsForFlag}
                onChange={(e) =>
                  setThresholds((t) => ({ ...t, minComplaintsForFlag: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Min Indicators Triggered
              <input
                type="number"
                min="2"
                max="4"
                value={thresholds.minIndicatorsTriggered}
                onChange={(e) =>
                  setThresholds((t) => ({ ...t, minIndicatorsTriggered: Number(e.target.value) }))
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
            {savingConfig ? 'Saving...' : 'Save Configuration'}
          </button>
        </form>
      )}
    </div>
  )
}
