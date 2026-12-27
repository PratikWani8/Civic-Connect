import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  writeBatch,
  orderBy,
  query,
} from 'firebase/firestore'
import { db } from '@/firebase/services'

export const ASSESSMENTS_COLLECTION = 'infrastructureRiskAssessments'
export const RISK_HISTORY_COLLECTION = 'infrastructureRiskHistory'
export const RECOMMENDATIONS_COLLECTION = 'maintenanceRecommendations'

export async function fetchComplaintsForRiskAnalysis(customDb = db) {
  const snap = await getDocs(collection(customDb, 'issues'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function fetchPersistedAssessments(customDb = db) {
  const q = query(collection(customDb, ASSESSMENTS_COLLECTION), orderBy('riskScore', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function fetchPersistedRecommendations(customDb = db) {
  const q = query(collection(customDb, RECOMMENDATIONS_COLLECTION), orderBy('riskScore', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/**
 * Persists risk assessments, appends history snapshots, and deduplicates recommendations.
 * Never overwrites existing recommendation lifecycle statuses once an admin has acted.
 */
export async function persistRiskReassessment(
  { assessments = [], recommendations = [] },
  user,
  customDb = db
) {
  const batch = writeBatch(customDb)

  for (const a of assessments.slice(0, 120)) {
    const ref = doc(customDb, ASSESSMENTS_COLLECTION, a.id)
    batch.set(
      ref,
      {
        ...a,
        assessedBy: user?.uid || 'system',
        assessedAt: serverTimestamp(),
      },
      { merge: true }
    )

    const histRef = doc(collection(customDb, RISK_HISTORY_COLLECTION))
    batch.set(histRef, {
      assessmentId: a.id,
      location: a.location,
      category: a.category,
      riskScore: a.riskScore,
      riskLevel: a.riskLevel,
      assessmentVersion: a.assessmentVersion,
      recordedAt: serverTimestamp(),
    })
  }

  for (const rec of recommendations.slice(0, 100)) {
    const ref = doc(customDb, RECOMMENDATIONS_COLLECTION, rec.id)
    const existing = await getDoc(ref)
    if (existing.exists()) {
      batch.update(ref, {
        riskScore: rec.riskScore,
        riskLevel: rec.riskLevel,
        explanation: rec.explanation,
        relatedComplaintIds: rec.relatedComplaintIds,
        updatedAt: serverTimestamp(),
      })
    } else {
      batch.set(ref, {
        ...rec,
        createdBy: user?.uid || 'system',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }
  }

  await batch.commit()
}

export async function updateRecommendationStatus(
  recommendationId,
  { status, notes, departmentId },
  user,
  customDb = db
) {
  const ref = doc(customDb, RECOMMENDATIONS_COLLECTION, recommendationId)
  const snap = await getDoc(ref)
  if (!snap.exists()) {
    throw new Error('Recommendation record not found. Run reassessment & save first.')
  }

  const batch = writeBatch(customDb)
  const updates = {
    status,
    updatedBy: user?.uid || 'unknown',
    updatedAt: serverTimestamp(),
  }
  if (notes !== undefined) updates.notes = notes.trim()
  if (departmentId !== undefined) updates.departmentId = departmentId

  batch.update(ref, updates)

  const histRef = doc(collection(customDb, RECOMMENDATIONS_COLLECTION, recommendationId, 'history'))
  batch.set(histRef, {
    fromStatus: snap.data().status || 'generated',
    toStatus: status,
    notes: (notes || '').trim() || `Status updated to ${status}.`,
    actorUid: user?.uid || 'unknown',
    actorName: user?.name || user?.email || 'Administrator',
    createdAt: serverTimestamp(),
  })

  await batch.commit()
}

export async function fetchAssessmentHistory(assessmentId, customDb = db) {
  if (!assessmentId) return []
  const q = query(
    collection(customDb, RISK_HISTORY_COLLECTION),
    orderBy('recordedAt', 'desc')
  )
  const snap = await getDocs(q)
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((entry) => entry.assessmentId === assessmentId)
    .slice(0, 12)
}

export async function fetchRecommendationHistory(recommendationId, customDb = db) {
  if (!recommendationId) return []
  const q = query(
    collection(customDb, RECOMMENDATIONS_COLLECTION, recommendationId, 'history'),
    orderBy('createdAt', 'desc')
  )
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}
