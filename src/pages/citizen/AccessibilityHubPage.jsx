import { useState, useEffect, useMemo } from 'react'
import { toast } from 'react-hot-toast'
import {
  Accessibility,
  AlertTriangle,
  CheckCircle2,
  Flag,
  List,
  MapPin,
  Navigation,
  Plus,
  ThumbsUp,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { AccessibilityBarrierMap } from '@/components/citizen/AccessibilityBarrierMap'
import {
  ACCESSIBILITY_ROUTE_DISCLAIMER,
  BARRIER_CATEGORIES,
  BARRIER_CATEGORY_MAP,
  BARRIER_RESOLUTION_MAP,
  BARRIER_SEVERITIES,
  BARRIER_SEVERITY_MAP,
  BARRIER_VERIFICATION_MAP,
  ROUTE_PREFERENCES,
} from '@/config/accessibility'
import {
  createAccessibilityBarrier,
  submitCommunityFeedback,
  subscribeAccessibilityBarriers,
} from '@/firebase/accessibilityBarriers'
import {
  buildFallbackDirectEstimate,
  fetchPedestrianRoutes,
  rankAccessibleRoutes,
} from '@/utils/accessibilityRouting'

const EMPTY_REPORT_FORM = {
  category: 'blocked_sidewalk',
  title: '',
  description: '',
  address: '',
  ward: '',
  severity: 'medium',
}

function formatDistance(meters) {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`
  return `${Math.round(meters)} m`
}

function formatDuration(seconds) {
  const mins = Math.max(1, Math.round(seconds / 60))
  return `${mins} min`
}

export function AccessibilityHubPage() {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('routes')
  const [barriers, setBarriers] = useState([])
  const [loading, setLoading] = useState(true)

  // Filters
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  // Map pick mode
  const [pickMode, setPickMode] = useState(null) // null | 'origin' | 'destination' | 'report'
  const [origin, setOrigin] = useState(null)
  const [destination, setDestination] = useState(null)
  const [pickedLocation, setPickedLocation] = useState(null)

  // Routing
  const [preferences, setPreferences] = useState({
    wheelchair: true,
    avoidStairs: true,
    avoidObstructions: true,
    fewerBarriers: true,
    preferVerifiedInfo: true,
  })
  const [routes, setRoutes] = useState([])
  const [selectedRouteId, setSelectedRouteId] = useState(null)
  const [routingLoading, setRoutingLoading] = useState(false)
  const [routingError, setRoutingError] = useState(null)

  // Report Form
  const [reportForm, setReportForm] = useState(EMPTY_REPORT_FORM)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const unsub = subscribeAccessibilityBarriers(
      (data) => {
        setBarriers(data)
        setLoading(false)
      },
      (err) => {
        console.error('Failed to load accessibility barriers:', err)
        toast.error('Failed to load accessibility barrier reports.')
        setLoading(false)
      }
    )
    return unsub
  }, [])

  const filteredBarriers = useMemo(() => {
    return barriers.filter((b) => {
      if (categoryFilter !== 'all' && b.category !== categoryFilter) return false
      if (statusFilter !== 'all' && b.resolutionStatus !== statusFilter) return false
      return true
    })
  }, [barriers, categoryFilter, statusFilter])

  const myBarriers = useMemo(
    () => barriers.filter((b) => b.reportedBy === user?.uid),
    [barriers, user?.uid]
  )

  const handleMapClick = (latLng) => {
    if (pickMode === 'origin') {
      setOrigin(latLng)
      setPickMode(null)
    } else if (pickMode === 'destination') {
      setDestination(latLng)
      setPickMode(null)
    } else if (pickMode === 'report') {
      setPickedLocation(latLng)
      setPickMode(null)
    }
  }

  const handleUseMyLocation = (target) => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported in this browser. Please click the map instead.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        if (target === 'origin') setOrigin(coords)
        if (target === 'report') setPickedLocation(coords)
        toast.success('Current location captured.')
      },
      () => {
        toast.error('Could not retrieve location. Please select manually on the map.')
      }
    )
  }

  const handleFindRoutes = async () => {
    if (!origin || !destination) {
      toast.error('Please select both a starting point and a destination on the map.')
      return
    }
    setRoutingLoading(true)
    setRoutingError(null)
    try {
      const candidates = await fetchPedestrianRoutes(origin, destination)
      const ranked = rankAccessibleRoutes(candidates, barriers, preferences)
      setRoutes(ranked)
      setSelectedRouteId(ranked[0]?.id || null)
    } catch (err) {
      setRoutingError(
        `${err.message} Showing a direct-line estimate instead — this is not a verified walking path.`
      )
      const fallback = buildFallbackDirectEstimate(origin, destination)
      if (fallback) {
        const ranked = rankAccessibleRoutes([fallback], barriers, preferences)
        setRoutes(ranked)
        setSelectedRouteId(ranked[0]?.id || null)
      }
    } finally {
      setRoutingLoading(false)
    }
  }

  const handleSubmitReport = async (e) => {
    e.preventDefault()
    if (!pickedLocation) {
      toast.error('Please select the barrier location on the map or use GPS.')
      return
    }
    try {
      setSubmitting(true)
      await createAccessibilityBarrier(
        {
          ...reportForm,
          location: {
            latitude: pickedLocation.lat,
            longitude: pickedLocation.lng,
          },
        },
        user
      )
      toast.success('Accessibility barrier reported. Thank you for helping keep routes inclusive!')
      setReportForm(EMPTY_REPORT_FORM)
      setPickedLocation(null)
      setActiveTab('barriers')
    } catch (err) {
      toast.error(err.message || 'Failed to submit accessibility barrier.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCommunityAction = async (barrierId, action) => {
    try {
      await submitCommunityFeedback(barrierId, action, '', user)
      toast.success('Thank you! Your community feedback has been recorded.')
    } catch (err) {
      toast.error(err.message || 'Failed to submit feedback.')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          <Accessibility className="h-6 w-6 text-primary-600" />
          Accessible Route Intelligence &amp; Barrier Mapping
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Report pedestrian obstacles, explore known accessibility barriers, and evaluate walking routes against reported conditions.
        </p>
      </div>

      {/* Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>{ACCESSIBILITY_ROUTE_DISCLAIMER}</p>
      </div>

      {/* Map Filters + Map */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by barrier category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          >
            <option value="all">All Categories</option>
            {BARRIER_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <select
            aria-label="Filter by resolution status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          >
            <option value="all">All Statuses</option>
            <option value="reported">Reported</option>
            <option value="verified">Verified</option>
            <option value="resolution_in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </select>
          {pickMode && (
            <button
              type="button"
              onClick={() => setPickMode(null)}
              className="ml-auto rounded border border-red-300 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50"
            >
              Cancel map selection
            </button>
          )}
        </div>

        <AccessibilityBarrierMap
          barriers={filteredBarriers}
          routes={routes}
          selectedRouteId={selectedRouteId}
          origin={origin}
          destination={destination}
          pickedLocation={pickedLocation}
          pickMode={pickMode}
          onMapClick={handleMapClick}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-800" role="tablist">
        {[
          { id: 'routes', label: 'Find Accessible Routes', icon: Navigation },
          { id: 'barriers', label: `Barrier List (${filteredBarriers.length})`, icon: List },
          { id: 'report', label: 'Report a Barrier', icon: Plus },
          { id: 'mine', label: `My Reports (${myBarriers.length})`, icon: Flag },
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

      {/* Tab: Route Intelligence */}
      {activeTab === 'routes' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <h2 className="font-semibold text-gray-900 dark:text-white">Route Planner</h2>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickMode('origin')}
                  className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-left text-xs hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                >
                  <span className="block font-medium text-gray-900 dark:text-white">Starting Point</span>
                  <span className="text-gray-500">
                    {origin ? `${origin.lat.toFixed(5)}, ${origin.lng.toFixed(5)}` : 'Click to pick on map'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleUseMyLocation('origin')}
                  className="rounded-lg border border-gray-300 p-2 text-xs hover:bg-gray-50 dark:border-gray-700"
                  title="Use current GPS location"
                >
                  <MapPin className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPickMode('destination')}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-left text-xs hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
              >
                <span className="block font-medium text-gray-900 dark:text-white">Destination</span>
                <span className="text-gray-500">
                  {destination
                    ? `${destination.lat.toFixed(5)}, ${destination.lng.toFixed(5)}`
                    : 'Click to pick on map'}
                </span>
              </button>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Accessibility Preferences
              </legend>
              {ROUTE_PREFERENCES.map((pref) => (
                <label key={pref.id} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={Boolean(preferences[pref.id])}
                    onChange={(e) =>
                      setPreferences((p) => ({ ...p, [pref.id]: e.target.checked }))
                    }
                    className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                  />
                  {pref.label}
                </label>
              ))}
            </fieldset>

            <button
              type="button"
              onClick={handleFindRoutes}
              disabled={routingLoading}
              className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {routingLoading ? 'Evaluating Routes...' : 'Find Accessible Routes'}
            </button>
          </div>

          <div className="space-y-3 lg:col-span-2">
            {routingError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                {routingError}
              </div>
            )}

            {routes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900">
                Pick a starting point and destination on the map, then click &ldquo;Find Accessible Routes&rdquo;.
              </div>
            ) : (
              routes.map((route) => {
                const isSelected = route.id === selectedRouteId
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => setSelectedRouteId(route.id)}
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      isSelected
                        ? 'border-primary-500 bg-primary-50/40 dark:bg-primary-950/20'
                        : 'border-gray-200 bg-white hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-gray-900 dark:text-white">{route.label}</h3>
                        <p className="text-xs text-gray-500">
                          {formatDistance(route.distanceMeters)} &bull; ~{formatDuration(route.durationSeconds)} walk
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          route.coverageStatus === 'no_reported_barriers'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : route.coverageStatus === 'incomplete_info'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                              : 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300'
                        }`}
                      >
                        {route.barrierCount === 0
                          ? 'No reported barriers'
                          : `${route.barrierCount} reported barrier(s)`}
                      </span>
                    </div>

                    {route.barrierCategories.length > 0 && (
                      <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">
                        Affected types: {route.barrierCategories.join(', ')}
                      </p>
                    )}

                    <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-gray-600 dark:text-gray-400">
                      {route.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}

      {/* Tab: Accessible List View + Community Verification */}
      {(activeTab === 'barriers' || activeTab === 'mine') && (
        <div className="space-y-3">
          {(activeTab === 'mine' ? myBarriers : filteredBarriers).length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
              {loading ? 'Loading barrier reports...' : 'No accessibility barriers found.'}
            </div>
          ) : (
            (activeTab === 'mine' ? myBarriers : filteredBarriers).map((b) => {
              const cat = BARRIER_CATEGORY_MAP[b.category] || BARRIER_CATEGORY_MAP.other
              const sev = BARRIER_SEVERITY_MAP[b.severity] || BARRIER_SEVERITY_MAP.medium
              const ver = BARRIER_VERIFICATION_MAP[b.verificationStatus] || BARRIER_VERIFICATION_MAP.pending
              const res = BARRIER_RESOLUTION_MAP[b.resolutionStatus] || BARRIER_RESOLUTION_MAP.reported
              return (
                <article
                  key={b.id}
                  className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-gray-900 dark:text-white">{b.title}</h3>
                      <p className="text-xs text-gray-500">
                        {b.reportCode} &bull; {cat.label}
                        {b.address ? ` &bull; ${b.address}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${sev.badgeClass}`}>
                        {sev.label}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ver.badgeClass}`}>
                        {ver.label}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${res.badgeClass}`}>
                        {res.label}
                      </span>
                    </div>
                  </div>
                  {b.description && (
                    <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">{b.description}</p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3 text-xs dark:border-gray-800">
                    <button
                      type="button"
                      onClick={() => handleCommunityAction(b.id, 'confirm_exists')}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                      Still Exists ({b.communityConfirmations || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCommunityAction(b.id, 'report_removed')}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Removed ({b.communityRemovalReports || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCommunityAction(b.id, 'flag_incorrect')}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Flag ({b.communityFlags || 0})
                    </button>
                  </div>
                </article>
              )
            })
          )}
        </div>
      )}

      {/* Tab: Report a Barrier */}
      {activeTab === 'report' && (
        <form
          onSubmit={handleSubmitReport}
          className="max-w-2xl space-y-4 rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900"
        >
          <h2 className="font-semibold text-gray-900 dark:text-white">
            Report an Accessibility Barrier
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Barrier Category
              <select
                value={reportForm.category}
                onChange={(e) => setReportForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                {BARRIER_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Reported Severity
              <select
                value={reportForm.severity}
                onChange={(e) => setReportForm((f) => ({ ...f, severity: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                {BARRIER_SEVERITIES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
            Report Title
            <input
              type="text"
              required
              placeholder="e.g., Missing curb ramp at Main St crosswalk"
              value={reportForm.title}
              onChange={(e) => setReportForm((f) => ({ ...f, title: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
          </label>

          <label className="block space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
            Description
            <textarea
              rows={3}
              required
              placeholder="Describe the obstacle and how it affects pedestrian or wheelchair access..."
              value={reportForm.description}
              onChange={(e) => setReportForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Address / Landmark (optional)
              <input
                type="text"
                value={reportForm.address}
                onChange={(e) => setReportForm((f) => ({ ...f, address: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-gray-700 dark:text-gray-300">
              Ward / Area (optional)
              <input
                type="text"
                value={reportForm.ward}
                onChange={(e) => setReportForm((f) => ({ ...f, ward: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPickMode('report')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
            >
              <MapPin className="h-4 w-4" />
              {pickedLocation
                ? `Location Selected (${pickedLocation.lat.toFixed(4)}, ${pickedLocation.lng.toFixed(4)})`
                : 'Select Location on Map'}
            </button>
            <button
              type="button"
              onClick={() => handleUseMyLocation('report')}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
            >
              Use GPS Location
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Accessibility Report'}
          </button>
        </form>
      )}
    </div>
  )
}
