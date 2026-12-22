import { useState, useEffect } from 'react'
import { collection, getDocs } from 'firebase/firestore'
import {
  Route as RouteIcon,
  Truck,
  Sparkles,
  MapPin,
  CheckCircle2,
  Navigation,
  Loader2,
  Calendar,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { db } from '@/firebase/services'
import { useAuth } from '@/hooks/useAuth'
import {
  clusterPendingIssuesIntoWorkOrders,
  buildWorkOrderNavigationUrls,
} from '@/utils/workOrderClustering'
import { createWorkOrder, subscribeWorkOrders } from '@/firebase/workOrders'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const workOrderStatusVariant = {
  Draft: 'secondary',
  Dispatched: 'default',
  'In Progress': 'warning',
  Completed: 'success',
}

export function WorkOrderDispatchPanel({ complaints = [] }) {
  const { user } = useAuth()
  const [officers, setOfficers] = useState([])
  const [workOrders, setWorkOrders] = useState([])
  const [draftClusters, setDraftClusters] = useState([])
  const [radiusMeters, setRadiusMeters] = useState(2000)
  const [highPriorityOnly, setHighPriorityOnly] = useState(true)
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [dispatchingId, setDispatchingId] = useState(null)
  const [loadingOrders, setLoadingOrders] = useState(true)

  useEffect(() => {
    getDocs(collection(db, 'officers'))
      .then((snap) => {
        setOfficers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      })
      .catch((err) => {
        console.warn('Could not load officers list:', err?.message || err)
      })

    const unsub = subscribeWorkOrders(
      (list) => {
        setWorkOrders(list)
        setLoadingOrders(false)
      },
      () => setLoadingOrders(false)
    )
    return () => unsub()
  }, [])

  const handleGenerateClusters = () => {
    const clusters = clusterPendingIssuesIntoWorkOrders(complaints, {
      radiusMeters: Number(radiusMeters) || 2000,
      highPriorityOnly,
      scheduledDate,
    })

    if (clusters.length === 0) {
      toast.error('No eligible pending geo-tagged complaints found for clustering.')
      setDraftClusters([])
      return
    }

    // Auto-match first available officer in matching department if possible
    const enriched = clusters.map((cluster) => {
      const matchedOfficer = officers.find(
        (o) =>
          o.active !== false &&
          (!o.department ||
            o.department.toLowerCase() === cluster.department.toLowerCase())
      ) || officers.find((o) => o.active !== false)

      return {
        ...cluster,
        assignedCrewId: matchedOfficer?.id || matchedOfficer?.uid || '',
        assignedCrewName: matchedOfficer?.name || matchedOfficer?.displayName || '',
      }
    })

    setDraftClusters(enriched)
    toast.success(`Generated ${enriched.length} route-optimized Work Order cluster(s).`)
  }

  const handleAssignCrew = (tempId, crewId) => {
    const officer = officers.find((o) => (o.id || o.uid) === crewId)
    setDraftClusters((prev) =>
      prev.map((c) =>
        c.tempId === tempId
          ? {
              ...c,
              assignedCrewId: crewId,
              assignedCrewName: officer?.name || officer?.displayName || '',
            }
          : c
      )
    )
  }

  const handleDispatchCluster = async (cluster) => {
    setDispatchingId(cluster.tempId)
    try {
      await createWorkOrder(cluster, user?.uid)
      setDraftClusters((prev) => prev.filter((c) => c.tempId !== cluster.tempId))
      toast.success(
        `Work Order dispatched (${cluster.ticketIds.length} stop${cluster.ticketIds.length === 1 ? '' : 's'}).`
      )
    } catch (err) {
      console.error('Failed to dispatch work order:', err)
      toast.error(err?.message || 'Failed to dispatch work order')
    } finally {
      setDispatchingId(null)
    }
  }

  return (
    <div className="space-y-6" data-testid="work-order-dispatch-panel">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <RouteIcon className="h-5 w-5 text-primary-600" />
                Automated Smart Dispatch &amp; Route-Optimized Work Orders
              </CardTitle>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Clusters pending high-priority issues within a spatial radius using DBSCAN and sequences stops by optimal visiting order.
              </p>
            </div>
            <Button
              type="button"
              data-testid="generate-work-orders-btn"
              onClick={handleGenerateClusters}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" />
              Generate Daily Work Orders
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 font-medium text-gray-700 dark:text-gray-300">
              Cluster Radius:
              <select
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                className="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900"
              >
                <option value={1000}>1 km</option>
                <option value={2000}>2 km (Default)</option>
                <option value={5000}>5 km</option>
              </select>
            </label>

            <label className="flex items-center gap-2 font-medium text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                checked={highPriorityOnly}
                onChange={(e) => setHighPriorityOnly(e.target.checked)}
                className="rounded border-gray-300"
              />
              High &amp; Urgent priority only
            </label>

            <label className="flex items-center gap-2 font-medium text-gray-700 dark:text-gray-300">
              <Calendar className="h-3.5 w-3.5 text-gray-500" />
              Scheduled Date:
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs dark:border-gray-700 dark:bg-gray-900"
              />
            </label>
          </div>
        </CardContent>
      </Card>

      {draftClusters.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            Generated Draft Work Orders ({draftClusters.length})
          </h3>

          <div className="grid gap-4 md:grid-cols-2">
            {draftClusters.map((cluster) => {
              const nav = buildWorkOrderNavigationUrls(cluster.stops)
              const isDispatching = dispatchingId === cluster.tempId

              return (
                <Card
                  key={cluster.tempId}
                  className="border-primary-200 dark:border-primary-900/50"
                >
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline">{cluster.wardId}</Badge>
                          <Badge variant="secondary">{cluster.department}</Badge>
                          <span className="text-xs font-semibold text-primary-700 dark:text-primary-400">
                            {cluster.ticketIds.length} stop{cluster.ticketIds.length === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>
                      {nav.googleMapsMultiStopUrl && (
                        <a
                          href={nav.googleMapsMultiStopUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <Navigation className="h-3.5 w-3.5" /> Preview Route
                        </a>
                      )}
                    </div>

                    <ol className="space-y-1.5 text-xs border-l-2 border-primary-200 dark:border-primary-800 pl-3">
                      {cluster.stops.map((stop) => (
                        <li key={stop.issueId} className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-gray-800 dark:text-gray-200">
                            #{stop.order} {stop.title}
                          </span>
                          <Badge variant="outline" className="text-[10px] shrink-0">
                            {stop.priority}
                          </Badge>
                        </li>
                      ))}
                    </ol>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                      <select
                        value={cluster.assignedCrewId}
                        onChange={(e) => handleAssignCrew(cluster.tempId, e.target.value)}
                        className="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900 flex-1 min-w-[160px]"
                      >
                        <option value="">Unassigned (Save as Draft)</option>
                        {officers.map((o) => {
                          const oid = o.id || o.uid
                          return (
                            <option key={oid} value={oid}>
                              {o.name || o.displayName || oid} {o.department ? `(${o.department})` : ''}
                            </option>
                          )
                        })}
                      </select>

                      <Button
                        type="button"
                        size="sm"
                        disabled={isDispatching}
                        onClick={() => handleDispatchCluster(cluster)}
                        className="gap-1.5 text-xs"
                      >
                        {isDispatching ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Truck className="h-3.5 w-3.5" />
                        )}
                        {cluster.assignedCrewId ? 'Dispatch Work Order' : 'Save Draft'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Active &amp; Dispatched Work Orders</CardTitle>
        </CardHeader>
        <CardContent>
          {loadingOrders ? (
            <div className="flex items-center gap-2 text-sm text-gray-500 py-4">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading work orders...
            </div>
          ) : workOrders.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">
              No work orders created yet. Click &ldquo;Generate Daily Work Orders&rdquo; above to cluster pending issues.
            </p>
          ) : (
            <div className="space-y-3">
              {workOrders.map((wo) => (
                <div
                  key={wo.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-gray-800 p-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-gray-600 dark:text-gray-400">
                        WO-{wo.id.slice(0, 6).toUpperCase()}
                      </span>
                      <Badge variant={workOrderStatusVariant[wo.status] || 'default'}>
                        {wo.status}
                      </Badge>
                      {wo.fieldProgressStatus && wo.status !== 'Completed' && (
                        <Badge variant="outline" className="text-[11px]">
                          {wo.fieldProgressStatus}
                        </Badge>
                      )}
                      <span className="text-xs text-gray-500">
                        {wo.wardId} • {wo.department}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-600 dark:text-gray-400">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" /> {wo.ticketIds?.length || 0} stops
                      </span>
                      <span>Scheduled: {wo.scheduledDate || 'Today'}</span>
                      {wo.assignedCrewName && (
                        <span className="inline-flex items-center gap-1 font-medium text-gray-800 dark:text-gray-200">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Crew: {wo.assignedCrewName}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
