import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import {
  AlertTriangle,
  ExternalLink,
  GitBranch,
  Lightbulb,
  Network,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import {
  DEFAULT_INTELLIGENCE_CONFIG,
  INTELLIGENCE_DISCLAIMER,
  INVESTIGATION_STATUS_MAP,
  INVESTIGATION_STATUSES,
} from '@/config/rootCauseIntelligence'
import { runRootCauseAnalysis } from '@/utils/rootCauseEngine'
import {
  fetchAllComplaintsForIntelligence,
  persistAnalysisResults,
  reviewRootCauseHypothesis,
} from '@/firebase/rootCauseIntelligence'

function layoutGraphNodes(nodes) {
  const rootNodes = nodes.filter((n) => n.type === 'root_cause')
  const complaintNodes = nodes.filter((n) => n.type === 'complaint')
  const positions = new Map()

  const width = 760
  const rootSpacing = width / Math.max(1, rootNodes.length + 1)
  rootNodes.forEach((n, idx) => {
    positions.set(n.id, { x: Math.round(rootSpacing * (idx + 1)), y: 110 })
  })

  const compSpacing = width / Math.max(1, complaintNodes.length + 1)
  complaintNodes.forEach((n, idx) => {
    positions.set(n.id, {
      x: Math.round(compSpacing * (idx + 1)),
      y: idx % 2 === 0 ? 290 : 350,
    })
  })

  return positions
}

export function AdminIntelligenceCenterPage() {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('graph')
  const [complaints, setComplaints] = useState([])
  const [analysis, setAnalysis] = useState({
    analyzedCount: 0,
    relationships: [],
    rootCauses: [],
    recommendations: [],
    graph: { nodes: [], edges: [] },
  })
  const [loading, setLoading] = useState(true)
  const [persisting, setPersisting] = useState(false)

  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [selectedRootCause, setSelectedRootCause] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [reviewForm, setReviewForm] = useState({
    status: 'under_review',
    notes: '',
    rejectionReason: '',
  })

  const executeAnalysis = (rawComplaints) => {
    const result = runRootCauseAnalysis(rawComplaints, DEFAULT_INTELLIGENCE_CONFIG)
    setAnalysis(result)
    return result
  }

  useEffect(() => {
    let active = true
    fetchAllComplaintsForIntelligence()
      .then((data) => {
        if (!active) return
        setComplaints(data)
        executeAnalysis(data)
      })
      .catch((err) => {
        console.error('Failed to load complaints for intelligence analysis:', err)
        toast.error('Failed to load complaints.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleRunAndPersist = async () => {
    try {
      setPersisting(true)
      const result = executeAnalysis(complaints)
      await persistAnalysisResults(result, user)
      toast.success(
        `Analysis saved: ${result.relationships.length} relationship(s), ${result.rootCauses.length} hypothesis(es).`
      )
    } catch (err) {
      toast.error(err.message || 'Failed to persist analysis results.')
    } finally {
      setPersisting(false)
    }
  }

  const handleReviewSubmit = async (e) => {
    e.preventDefault()
    if (!selectedRootCause) return
    try {
      await reviewRootCauseHypothesis(selectedRootCause.id, reviewForm, user)
      toast.success('Investigation review saved.')
      setAnalysis((prev) => ({
        ...prev,
        rootCauses: prev.rootCauses.map((rc) =>
          rc.id === selectedRootCause.id ? { ...rc, status: reviewForm.status } : rc
        ),
      }))
      setSelectedRootCause((prev) => (prev ? { ...prev, status: reviewForm.status } : null))
    } catch (err) {
      toast.error(err.message || 'Failed to save review.')
    }
  }

  const filteredRootCauses = useMemo(() => {
    return analysis.rootCauses.filter(
      (rc) => statusFilter === 'all' || rc.status === statusFilter
    )
  }, [analysis.rootCauses, statusFilter])

  const nodePositions = useMemo(
    () => layoutGraphNodes(analysis.graph.nodes.slice(0, 40)),
    [analysis.graph.nodes]
  )

  const selectedNode = useMemo(
    () => analysis.graph.nodes.find((n) => n.id === selectedNodeId) || null,
    [analysis.graph.nodes, selectedNodeId]
  )

  const connectedEdges = useMemo(() => {
    if (!selectedNodeId) return new Set()
    return new Set(
      analysis.graph.edges
        .filter((e) => e.source === selectedNodeId || e.target === selectedNodeId)
        .map((e) => e.id)
    )
  }, [analysis.graph.edges, selectedNodeId])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            <Network className="h-6 w-6 text-primary-600" />
            Civic Intelligence Center
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Root-cause relationship graph, recurring failure detection, and evidence-based investigation queue.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunAndPersist}
          disabled={persisting || loading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${persisting ? 'animate-spin' : ''}`} />
          {persisting ? 'Saving Analysis...' : 'Run Analysis & Save'}
        </button>
      </div>

      {/* Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>{INTELLIGENCE_DISCLAIMER}</p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Analyzed Complaints', value: analysis.analyzedCount, color: 'text-gray-900 dark:text-white' },
          { label: 'Detected Relationships', value: analysis.relationships.length, color: 'text-sky-600' },
          { label: 'Suspected Root Causes', value: analysis.rootCauses.length, color: 'text-violet-600' },
          { label: 'Interventions Suggested', value: analysis.recommendations.length, color: 'text-emerald-600' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <p className="text-xs font-medium text-gray-500">{kpi.label}</p>
            <p className={`mt-1 text-2xl font-bold ${kpi.color}`}>{loading ? '—' : kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-800" role="tablist">
        {[
          { id: 'graph', label: 'Intelligence Graph', icon: GitBranch },
          { id: 'queue', label: `Investigation Queue (${analysis.rootCauses.length})`, icon: ShieldCheck },
          { id: 'interventions', label: `Interventions (${analysis.recommendations.length})`, icon: Lightbulb },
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

      {/* Tab: Interactive SVG Intelligence Graph */}
      {activeTab === 'graph' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white p-4 lg:col-span-2 dark:border-gray-800 dark:bg-gray-900">
            {analysis.graph.nodes.length === 0 ? (
              <div className="py-16 text-center text-sm text-gray-500">
                No interconnected complaint clusters detected yet. As related grievances are filed, they will appear here.
              </div>
            ) : (
              <svg viewBox="0 0 760 420" className="h-[420px] w-full">
                {analysis.graph.edges.map((edge) => {
                  const s = nodePositions.get(edge.source)
                  const t = nodePositions.get(edge.target)
                  if (!s || !t) return null
                  const isHighlighted = connectedEdges.has(edge.id)
                  return (
                    <line
                      key={edge.id}
                      x1={s.x}
                      y1={s.y}
                      x2={t.x}
                      y2={t.y}
                      stroke={edge.confirmed ? '#059669' : isHighlighted ? '#2563eb' : '#cbd5e1'}
                      strokeWidth={isHighlighted ? 3 : 1.5}
                      strokeDasharray={edge.confirmed ? undefined : '5 4'}
                    />
                  )
                })}

                {analysis.graph.nodes.slice(0, 40).map((node) => {
                  const pos = nodePositions.get(node.id)
                  if (!pos) return null
                  const isRoot = node.type === 'root_cause'
                  const isSelected = node.id === selectedNodeId
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      onClick={() => setSelectedNodeId(node.id)}
                      className="cursor-pointer"
                    >
                      <circle
                        r={isRoot ? 26 : 18}
                        fill={isRoot ? '#7c3aed' : '#0284c7'}
                        stroke={isSelected ? '#111827' : '#ffffff'}
                        strokeWidth={isSelected ? 3 : 2}
                      />
                      <text
                        y={isRoot ? 42 : 34}
                        textAnchor="middle"
                        className="fill-gray-700 text-[10px] font-medium dark:fill-gray-300"
                      >
                        {node.label.slice(0, 22)}
                      </text>
                    </g>
                  )
                })}
              </svg>
            )}
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-gray-500">
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-violet-600" /> Root-Cause Hypothesis</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-sky-600" /> Grievance Node</span>
              <span>Solid Edge = Verified &bull; Dashed Edge = Suggested Hypothesis</span>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            {!selectedNode ? (
              <p className="py-12 text-center text-sm text-gray-500">
                Click any node in the graph to inspect its details and connected relationships.
              </p>
            ) : (
              <div className="space-y-3 text-sm">
                <span className="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium capitalize dark:bg-gray-800">
                  {selectedNode.type.replaceAll('_', ' ')}
                </span>
                <h3 className="font-semibold text-gray-900 dark:text-white">{selectedNode.label}</h3>
                {selectedNode.subtitle && <p className="text-xs text-gray-600 dark:text-gray-300">{selectedNode.subtitle}</p>}
                {selectedNode.meta && <p className="text-xs text-gray-500">{selectedNode.meta}</p>}
                {selectedNode.confidenceScore != null && (
                  <p className="text-xs font-medium text-violet-700 dark:text-violet-300">
                    Confidence Score: {Math.round(selectedNode.confidenceScore * 100)}%
                  </p>
                )}
                {selectedNode.type === 'complaint' && (
                  <Link
                    to={`/admin/reports/${selectedNode.id}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Open Grievance Record
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Investigation Queue */}
      {activeTab === 'queue' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="all">All Investigation Statuses</option>
              {INVESTIGATION_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>

            {filteredRootCauses.length === 0 ? (
              <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
                No suspected root causes match the current filter.
              </div>
            ) : (
              filteredRootCauses.map((rc) => {
                const st = INVESTIGATION_STATUS_MAP[rc.status] || INVESTIGATION_STATUS_MAP.suggested
                return (
                  <article
                    key={rc.id}
                    onClick={() => {
                      setSelectedRootCause(rc)
                      setReviewForm({ status: rc.status, notes: '', rejectionReason: '' })
                    }}
                    className={`cursor-pointer rounded-xl border p-4 transition ${
                      selectedRootCause?.id === rc.id
                        ? 'border-primary-500 bg-primary-50/40 dark:bg-primary-950/20'
                        : 'border-gray-200 bg-white hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-gray-900 dark:text-white">{rc.title}</h3>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${st.badgeClass}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      Ward: {rc.affectedWardId} &bull; Dept: {rc.department} &bull; Confidence: {Math.round(rc.confidenceScore * 100)}%
                    </p>
                    <p className="mt-2 text-xs text-gray-700 dark:text-gray-300">{rc.description}</p>
                  </article>
                )
              })
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            {!selectedRootCause ? (
              <p className="py-12 text-center text-sm text-gray-500">
                Select a hypothesis to inspect evidence and record an administrator decision.
              </p>
            ) : (
              <form onSubmit={handleReviewSubmit} className="space-y-3">
                <h3 className="font-semibold text-gray-900 dark:text-white">{selectedRootCause.title}</h3>
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-gray-600 dark:text-gray-300">
                  {selectedRootCause.supportingEvidence.map((ev, i) => (
                    <li key={i}>{ev}</li>
                  ))}
                </ul>
                <select
                  value={reviewForm.status}
                  onChange={(e) => setReviewForm((f) => ({ ...f, status: e.target.value }))}
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                >
                  {INVESTIGATION_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  placeholder="Investigation notes"
                  value={reviewForm.notes}
                  onChange={(e) => setReviewForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
                {reviewForm.status === 'rejected' && (
                  <textarea
                    rows={2}
                    required
                    placeholder="Reason for rejecting hypothesis (required)"
                    value={reviewForm.rejectionReason}
                    onChange={(e) => setReviewForm((f) => ({ ...f, rejectionReason: e.target.value }))}
                    className="w-full rounded-lg border border-red-300 px-2.5 py-1.5 text-sm dark:border-red-800 dark:bg-gray-800 dark:text-white"
                  />
                )}
                <button
                  type="submit"
                  className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700"
                >
                  Save Decision
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Tab: Preventive Interventions */}
      {activeTab === 'interventions' && (
        <div className="space-y-3">
          {analysis.recommendations.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
              No preventive interventions suggested yet.
            </div>
          ) : (
            analysis.recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
              >
                <h3 className="font-semibold text-gray-900 dark:text-white">{rec.title}</h3>
                <p className="mt-1 text-xs text-gray-500">
                  Department: {rec.department} &bull; Related complaints: {rec.relatedComplaintIds.length}
                </p>
                <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">{rec.objective}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
