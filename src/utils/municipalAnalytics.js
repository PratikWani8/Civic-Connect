import { parseTimestamp, isSlaBreached } from './sla'

export const PUBLIC_WINDOW_SIZE = 500
export const isResolved = item => item.status === 'Resolved'
export const roundOne = value => Math.round(value * 10) / 10

export function ratingOf(item) {
  const rating = item.feedback?.rating ?? item.resolutionFeedback?.rating ?? item.rating
  return Number.isFinite(rating) && rating >= 1 && rating <= 5 ? rating : null
}

export function resolutionHours(item) {
  const start = parseTimestamp(item.createdAt)
  const end = parseTimestamp(item.resolvedAt)
  return isResolved(item) && start != null && end != null && end >= start
    ? (end - start) / 3600000 : null
}

export function summarizeComplaints(items, nowMs) {
  const total = items.length
  const resolved = items.filter(isResolved).length
  const ratings = items.map(ratingOf).filter(n => n != null)
  const durations = items.map(resolutionHours).filter(n => n != null)
  const timed = items.filter(c => parseTimestamp(c.createdAt) != null)
  const breached = timed.filter(c => isSlaBreached(c, nowMs)).length
  const average = values => values.length
    ? roundOne(values.reduce((a, b) => a + b, 0) / values.length) : null
  return {
    total, resolved, breached,
    ratedCount: ratings.length,
    durationCount: durations.length,
    slaCount: timed.length,
    avgRating: average(ratings),
    averageResolutionTimeHours: average(durations),
    slaComplianceRate: timed.length ? roundOne(100 * (timed.length - breached) / timed.length) : null,
    resolutionRate: total ? 100 * resolved / total : null,
  }
}

// Fetch one extra document so exactly filling a window does not imply truncation.
export function snapshotWindow(snapshot, limit) {
  return {
    records: snapshot.docs.slice(0, limit).map(doc => ({ ...doc.data(), id: doc.id })),
    source: {
      limit, updatedAt: Date.now(),
      partial: snapshot.docs.length > limit || !!snapshot.metadata?.fromCache || !!snapshot.metadata?.hasPendingWrites,
      cached: !!snapshot.metadata?.fromCache,
    },
  }
}

export function analyticsCoverage(source, evaluated, filters = {}, policyVersion) {
  const days = Number(filters.timeWindow)
  const period = days > 0 ? 'Last ' + days + ' days' : 'All dates'
  return {
    period, evaluated, filters: { ...filters }, policyVersion,
    limit: source.limit ?? null,
    status: source.partial == null ? 'Unknown' : source.partial ? 'Partial' : 'Complete',
    cached: !!source.cached,
    updatedAt: source.updatedAt ? new Date(source.updatedAt).toISOString() : null,
  }
}

export function coverageText(info) {
  const filters = Object.entries(info.filters)
    .filter(([key, value]) => key !== 'timeWindow' && value && value.toLowerCase() !== 'all')
    .map(([key, value]) => (key === 'resolutionSpeed' ? 'Speed' : key) + ' ' + value)
  return [
    info.status + (info.cached ? ' (cached)' : ''), info.period, ...filters,
    info.evaluated + (info.evaluated === 1 ? ' record evaluated' : ' records evaluated'), info.limit && 'Query window ' + info.limit,
    info.updatedAt && 'Updated ' + info.updatedAt.slice(0, 16).replace('T', ' ') + ' UTC', info.policyVersion && 'Policy v' + info.policyVersion,
  ].filter(Boolean).join(' | ')
}
