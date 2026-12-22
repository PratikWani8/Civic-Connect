import { parseCoordinates } from './geo'
import { parseTimestamp, isSlaBreached } from './sla'

const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const PHONE_REGEX = /(\+?\d[\d\s\-().]{7,}\d)/g

/**
 * Rounds a GPS coordinate to 3 decimal places (~100m grid) to protect citizen privacy.
 */
export function fuzzCoordinate(value, decimals = 3) {
  const num = typeof value === 'number' ? value : parseFloat(value)
  if (!Number.isFinite(num)) return null
  const factor = Math.pow(10, decimals)
  return Math.round(num * factor) / factor
}

/**
 * Strips emails and phone numbers from free-text fields.
 */
export function scrubPiiText(text) {
  if (typeof text !== 'string') return ''
  return text
    .replace(EMAIL_REGEX, '[REDACTED_EMAIL]')
    .replace(PHONE_REGEX, '[REDACTED_PHONE]')
    .trim()
}

/**
 * Strips all personally identifiable information (names, emails, phones, UIDs)
 * and fuzzes coordinates to a ~100m grid (3 decimal places).
 */
export function anonymizeComplaintRecord(complaint = {}) {
  const coords = parseCoordinates(complaint)
  const fuzzedLat = coords ? fuzzCoordinate(coords.lat, 3) : null
  const fuzzedLng = coords ? fuzzCoordinate(coords.lng, 3) : null

  const created = parseTimestamp(complaint.createdAt)
  const resolved = parseTimestamp(complaint.resolvedAt)
  const rating = Number(complaint.feedback?.rating ?? complaint.resolutionFeedback?.rating)

  return {
    id: complaint.complaintId || complaint.id || 'UNKNOWN',
    title: scrubPiiText(complaint.title || 'Civic Issue'),
    category: complaint.category || 'Other',
    department: complaint.department || 'General Municipal Operations',
    status: complaint.status || 'Pending',
    priority: complaint.priority || complaint.severity || 'Medium',
    wardId: complaint.wardId || complaint.ward || 'WARD-01',
    wardName: complaint.wardName || complaint.wardId || 'Ward',
    zoneName: complaint.zoneName || '',
    latitude: fuzzedLat,
    longitude: fuzzedLng,
    upvotesCount: Math.max(
      Number(complaint.upvotesCount) || 0,
      Number(complaint.endorsementCount) || 0
    ),
    slaBreached: isSlaBreached(complaint),
    satisfactionRating: Number.isFinite(rating) && rating >= 1 && rating <= 5 ? rating : null,
    createdAt: created ? created.toISOString() : null,
    resolvedAt: resolved ? resolved.toISOString() : null,
  }
}

/**
 * Builds an RFC 7946 GeoJSON FeatureCollection from anonymized complaints.
 */
export function buildPublicComplaintsGeoJson(complaints = []) {
  const features = []

  for (const raw of Array.isArray(complaints) ? complaints : []) {
    const clean = anonymizeComplaintRecord(raw)
    if (clean.latitude === null || clean.longitude === null) continue

    features.push({
      type: 'Feature',
      id: clean.id,
      geometry: {
        type: 'Point',
        coordinates: [clean.longitude, clean.latitude],
      },
      properties: {
        id: clean.id,
        title: clean.title,
        category: clean.category,
        department: clean.department,
        status: clean.status,
        priority: clean.priority,
        wardId: clean.wardId,
        wardName: clean.wardName,
        upvotesCount: clean.upvotesCount,
        slaBreached: clean.slaBreached,
        createdAt: clean.createdAt,
        resolvedAt: clean.resolvedAt,
      },
    })
  }

  return {
    type: 'FeatureCollection',
    generatedAt: new Date().toISOString(),
    count: features.length,
    features,
  }
}

/**
 * Computes citywide KPIs, Ward Equity Index, and Department Accountability Leaderboard.
 */
export function computeTransparencyMetrics(complaints = []) {
  const scrubbed = (Array.isArray(complaints) ? complaints : []).map(anonymizeComplaintRecord)
  const totalIssues = scrubbed.length
  const resolvedIssues = scrubbed.filter((c) => c.status === 'Resolved')
  const totalResolved = resolvedIssues.length
  const resolutionRate = totalIssues > 0 ? Math.round((totalResolved / totalIssues) * 100) : 0

  const deptMap = new Map()
  const wardMap = new Map()

  for (const item of scrubbed) {
    const dept = item.department || 'General Municipal Operations'
    if (!deptMap.has(dept)) {
      deptMap.set(dept, {
        department: dept,
        totalIssues: 0,
        resolvedIssues: 0,
        slaCompliantCount: 0,
        resolutionHoursSum: 0,
        resolutionHoursCount: 0,
        ratingSum: 0,
        ratingCount: 0,
      })
    }
    const dEntry = deptMap.get(dept)
    dEntry.totalIssues += 1
    if (!item.slaBreached) dEntry.slaCompliantCount += 1
    if (item.status === 'Resolved') {
      dEntry.resolvedIssues += 1
      if (item.createdAt && item.resolvedAt) {
        const hrs = Math.max(
          0.1,
          (new Date(item.resolvedAt).getTime() - new Date(item.createdAt).getTime()) / 3600000
        )
        dEntry.resolutionHoursSum += hrs
        dEntry.resolutionHoursCount += 1
      }
    }
    if (item.satisfactionRating !== null) {
      dEntry.ratingSum += item.satisfactionRating
      dEntry.ratingCount += 1
    }

    const ward = item.wardId || 'WARD-01'
    if (!wardMap.has(ward)) {
      wardMap.set(ward, { total: 0, resolved: 0 })
    }
    const wEntry = wardMap.get(ward)
    wEntry.total += 1
    if (item.status === 'Resolved') wEntry.resolved += 1
  }

  const departmentLeaderboard = Array.from(deptMap.values())
    .map((d) => {
      const slaComplianceRate =
        d.totalIssues > 0 ? Math.round((d.slaCompliantCount / d.totalIssues) * 100) : 100
      const avgResolutionHours =
        d.resolutionHoursCount > 0
          ? Math.round((d.resolutionHoursSum / d.resolutionHoursCount) * 10) / 10
          : 0
      const avgSatisfactionStars =
        d.ratingCount > 0 ? Math.round((d.ratingSum / d.ratingCount) * 10) / 10 : 0
      return {
        department: d.department,
        totalIssues: d.totalIssues,
        resolvedIssues: d.resolvedIssues,
        slaComplianceRate,
        avgResolutionHours,
        avgSatisfactionStars,
        ratingCount: d.ratingCount,
      }
    })
    .sort((a, b) => {
      if (b.slaComplianceRate !== a.slaComplianceRate) {
        return b.slaComplianceRate - a.slaComplianceRate
      }
      return b.avgSatisfactionStars - a.avgSatisfactionStars
    })

  // Ward Equity Index (0-100): measures parity of resolution rates across active wards
  const wardRates = Array.from(wardMap.values())
    .filter((w) => w.total > 0)
    .map((w) => (w.resolved / w.total) * 100)

  let wardEquityIndex = 100
  if (wardRates.length > 1) {
    const mean = wardRates.reduce((s, v) => s + v, 0) / wardRates.length
    const variance =
      wardRates.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / wardRates.length
    const stdDev = Math.sqrt(variance)
    wardEquityIndex = Math.max(0, Math.min(100, Math.round(100 - stdDev)))
  }

  const allResHours = departmentLeaderboard
    .filter((d) => d.avgResolutionHours > 0)
    .map((d) => d.avgResolutionHours)
  const avgCitywideResolutionHours =
    allResHours.length > 0
      ? Math.round((allResHours.reduce((s, v) => s + v, 0) / allResHours.length) * 10) / 10
      : 0

  return {
    scrubbedComplaints: scrubbed,
    totalIssues,
    totalResolved,
    resolutionRate,
    avgCitywideResolutionHours,
    wardEquityIndex,
    departmentLeaderboard,
  }
}

/**
 * Generates an embeddable HTML iframe snippet for external publications/neighborhood sites.
 */
export function buildEmbedWidgetSnippet({ origin = 'https://civicconnect.gov', wardId = 'WARD-01' } = {}) {
  const cleanOrigin = String(origin || 'https://civicconnect.gov').replace(/\/+$/, '')
  const src = `${cleanOrigin}/transparency/widget?wardId=${encodeURIComponent(wardId)}`
  return `<iframe src="${src}" title="Civic-Connect Ward Health Widget (${wardId})" width="360" height="240" style="border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>`
}
