import { Router } from 'express'
import { getFirestore } from 'firebase-admin/firestore'
import '../admin.js'

export const publicRouter = Router()

const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const PHONE_REGEX = /(\+?\d[\d\s\-().]{7,}\d)/g

function fuzzCoordinate(value: unknown, decimals = 3): number | null {
  const num = typeof value === 'number' ? value : parseFloat(String(value ?? ''))
  if (!Number.isFinite(num)) return null
  const factor = Math.pow(10, decimals)
  return Math.round(num * factor) / factor
}

function scrubPiiText(text: unknown): string {
  if (typeof text !== 'string') return ''
  return text
    .replace(EMAIL_REGEX, '[REDACTED_EMAIL]')
    .replace(PHONE_REGEX, '[REDACTED_PHONE]')
    .trim()
}

function toIsoDate(value: unknown): string | null {
  if (!value) return null
  if (typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString()
  }
  const d = new Date(value as string | number)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function anonymizeIssue(docId: string, data: Record<string, unknown>) {
  const lat = fuzzCoordinate(data.latitude ?? (data.location as Record<string, unknown>)?.lat, 3)
  const lng = fuzzCoordinate(data.longitude ?? (data.location as Record<string, unknown>)?.lng, 3)

  return {
    id: String(data.complaintId || docId),
    title: scrubPiiText(data.title || 'Civic Issue'),
    category: String(data.category || 'Other'),
    department: String(data.department || 'General Municipal Operations'),
    status: String(data.status || 'Pending'),
    priority: String(data.priority || data.severity || 'Medium'),
    wardId: String(data.wardId || data.ward || 'WARD-01'),
    wardName: String(data.wardName || data.wardId || 'Ward'),
    latitude: lat,
    longitude: lng,
    upvotesCount: Number(data.upvotesCount || data.endorsementCount || 0),
    createdAt: toIsoDate(data.createdAt),
    resolvedAt: toIsoDate(data.resolvedAt),
  }
}

/**
 * Public Open Data GeoJSON feed for GIS tools (QGIS, ArcGIS) with PII stripped,
 * coordinates fuzzed to 3 decimal places (~100m grid), and HTTP caching (max-age=300).
 */
publicRouter.get('/complaints.geojson', async (_req, res, next) => {
  try {
    const db = getFirestore()
    const snapshot = await db.collection('issues').limit(1000).get()

    const features = []
    for (const docSnap of snapshot.docs) {
      const clean = anonymizeIssue(docSnap.id, docSnap.data() || {})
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
          createdAt: clean.createdAt,
          resolvedAt: clean.resolvedAt,
        },
      })
    }

    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8')

    res.json({
      type: 'FeatureCollection',
      generatedAt: new Date().toISOString(),
      count: features.length,
      features,
    })
  } catch (err) {
    next(err)
  }
})

/**
 * Public Open Data JSON feed with HTTP caching (max-age=300).
 */
publicRouter.get('/complaints.json', async (_req, res, next) => {
  try {
    const db = getFirestore()
    const snapshot = await db.collection('issues').limit(1000).get()
    const records = snapshot.docs.map((d) => anonymizeIssue(d.id, d.data() || {}))

    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.json({
      generatedAt: new Date().toISOString(),
      count: records.length,
      data: records,
    })
  } catch (err) {
    next(err)
  }
})
