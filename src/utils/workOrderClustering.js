import { haversineDistance, parseCoordinates } from './geo'

const HIGH_PRIORITY_SET = new Set(['urgent', 'high', 'critical'])
const PENDING_STATUS_SET = new Set(['pending', 'reopened'])

const CATEGORY_TO_DEPARTMENT = {
  'Potholes & Road Damage': 'Roads & Infrastructure',
  'Streetlight Issues': 'Street Lighting & Electrical',
  'Water Leakage': 'Water Supply & Drainage',
  'Garbage & Sanitation': 'Sanitation & Waste Management',
  'Noise Pollution': 'Municipal Enforcement',
  'Illegal Construction': 'Urban Planning & Building',
  'Traffic Issues': 'Traffic & Mobility',
  Other: 'General Municipal Operations',
}

export function inferDepartmentFromIssue(issue) {
  if (issue?.department && String(issue.department).trim()) {
    return String(issue.department).trim()
  }
  return CATEGORY_TO_DEPARTMENT[issue?.category] || 'General Municipal Operations'
}

/**
 * Optimizes stop visiting order using Nearest-Neighbor greedy routing.
 *
 * @param {Array<Object>} tickets
 * @param {Object|null} startCoord
 * @returns {Array<Object>}
 */
export function optimizeRouteOrder(tickets = [], startCoord = null) {
  if (!Array.isArray(tickets) || tickets.length === 0) return []

  const withCoords = []
  const withoutCoords = []

  for (const t of tickets) {
    const coords = parseCoordinates(t)
    if (coords) {
      withCoords.push({ ...t, _coords: coords })
    } else {
      withoutCoords.push(t)
    }
  }

  if (withCoords.length <= 1) {
    return [...withCoords, ...withoutCoords].map((item, idx) => ({
      ...item,
      order: idx + 1,
    }))
  }

  const remaining = [...withCoords]
  const ordered = []

  let current = parseCoordinates(startCoord)
  if (!current) {
    // Start at the highest-priority or northernmost ticket
    remaining.sort((a, b) => {
      const aHigh = HIGH_PRIORITY_SET.has(String(a.priority || a.severity || '').toLowerCase()) ? 0 : 1
      const bHigh = HIGH_PRIORITY_SET.has(String(b.priority || b.severity || '').toLowerCase()) ? 0 : 1
      if (aHigh !== bHigh) return aHigh - bHigh
      return b._coords.lat - a._coords.lat
    })
    const first = remaining.shift()
    ordered.push(first)
    current = first._coords
  }

  while (remaining.length > 0) {
    let bestIdx = 0
    let bestDist = Infinity
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistance(current, remaining[i]._coords) ?? Infinity
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    }
    const [nextStop] = remaining.splice(bestIdx, 1)
    ordered.push(nextStop)
    current = nextStop._coords
  }

  return [...ordered, ...withoutCoords].map((item, idx) => {
    const clean = { ...item }
    delete clean._coords
    return {
      ...clean,
      order: idx + 1,
    }
  })
}

/**
 * Spatial DBSCAN clustering of pending high-priority issues within `radiusMeters` (default 2000m = 2 km).
 *
 * @param {Array<Object>} issues
 * @param {Object} [options]
 * @param {number} [options.radiusMeters=2000]
 * @param {boolean} [options.highPriorityOnly=true]
 * @param {string} [options.scheduledDate]
 * @returns {Array<Object>} Draft work orders with route-optimized stops
 */
export function clusterPendingIssuesIntoWorkOrders(issues = [], options = {}) {
  const {
    radiusMeters = 2000,
    highPriorityOnly = true,
    scheduledDate = new Date().toISOString().slice(0, 10),
  } = options

  if (!Array.isArray(issues) || issues.length === 0) return []

  const eligible = issues.filter((issue) => {
    if (!issue) return false
    const status = String(issue.status || '').trim().toLowerCase()
    if (!PENDING_STATUS_SET.has(status)) return false
    if (!parseCoordinates(issue)) return false
    if (highPriorityOnly) {
      const prio = String(issue.priority || issue.severity || '').trim().toLowerCase()
      return HIGH_PRIORITY_SET.has(prio)
    }
    return true
  })

  if (eligible.length === 0) return []

  // Partition by department first so each work order maps to one operational crew specialty
  const byDepartment = new Map()
  for (const issue of eligible) {
    const dept = inferDepartmentFromIssue(issue)
    if (!byDepartment.has(dept)) byDepartment.set(dept, [])
    byDepartment.get(dept).push(issue)
  }

  const workOrders = []

  for (const [department, deptIssues] of byDepartment.entries()) {
    const visited = new Set()

    const getNeighbors = (origin) =>
      deptIssues.filter((candidate) => {
        const d = haversineDistance(origin, candidate)
        return d !== null && d <= radiusMeters
      })

    for (const seed of deptIssues) {
      if (visited.has(seed.id)) continue
      visited.add(seed.id)

      const cluster = [seed]
      const queue = [...getNeighbors(seed)]

      while (queue.length > 0) {
        const current = queue.shift()
        if (!visited.has(current.id)) {
          visited.add(current.id)
          cluster.push(current)
          const subNeighbors = getNeighbors(current)
          for (const n of subNeighbors) {
            if (!visited.has(n.id)) {
              queue.push(n)
            }
          }
        }
      }

      const orderedStops = optimizeRouteOrder(cluster)
      const primaryWard = orderedStops[0]?.wardId || orderedStops[0]?.ward || 'WARD-01'
      const primaryWardName = orderedStops[0]?.wardName || primaryWard

      workOrders.push({
        tempId: `draft-${workOrders.length + 1}-${primaryWard}`,
        wardId: primaryWard,
        wardName: primaryWardName,
        department,
        assignedCrewId: '',
        assignedCrewName: '',
        ticketIds: orderedStops.map((s) => s.id),
        stops: orderedStops.map((s) => ({
          issueId: s.id,
          complaintId: s.complaintId || s.id,
          title: s.title || 'Civic Issue',
          category: s.category || 'General',
          priority: s.priority || s.severity || 'High',
          address: s.address || '',
          latitude: Number(s.latitude ?? s.lat),
          longitude: Number(s.longitude ?? s.lng),
          order: s.order,
          status: s.status || 'Pending',
          checked: false,
        })),
        status: 'Draft',
        fieldProgressStatus: 'En Route',
        scheduledDate,
      })
    }
  }

  return workOrders.sort((a, b) => b.ticketIds.length - a.ticketIds.length)
}

/**
 * Builds direct `geo:` intent and Google Maps multi-stop / single-stop navigation URLs.
 */
export function buildStopGeoIntentUrl(lat, lng, label = 'Civic Issue') {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return '#'
  return `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(label)})`
}

export function buildStopGoogleMapsUrl(lat, lng) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return '#'
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
}

export function buildWorkOrderNavigationUrls(stops = []) {
  const validStops = (Array.isArray(stops) ? stops : []).filter((s) =>
    Number.isFinite(Number(s?.latitude)) && Number.isFinite(Number(s?.longitude))
  )

  if (validStops.length === 0) {
    return { googleMapsMultiStopUrl: null, firstStopGeoUrl: null }
  }

  const last = validStops[validStops.length - 1]
  const waypoints = validStops
    .slice(0, -1)
    .map((s) => `${s.latitude},${s.longitude}`)
    .join('|')

  const params = new URLSearchParams({
    api: '1',
    destination: `${last.latitude},${last.longitude}`,
  })
  if (waypoints) {
    params.set('waypoints', waypoints)
  }

  return {
    googleMapsMultiStopUrl: `https://www.google.com/maps/dir/?${params.toString()}`,
    firstStopGeoUrl: buildStopGeoIntentUrl(validStops[0].latitude, validStops[0].longitude, validStops[0].title),
  }
}
