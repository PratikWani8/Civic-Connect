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
import { db } from './services'

export const RELATIONSHIPS_COLLECTION = 'issueRelationships'
export const ROOT_CAUSES_COLLECTION = 'rootCauses'
export const INVESTIGATIONS_COLLECTION = 'rootCauseInvestigations'
export const INTERVENTIONS_COLLECTION = 'interventionRecommendations'

export async function fetchAllComplaintsForIntelligence(customDb = db) {
  const snap = await getDocs(collection(customDb, 'issues'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function fetchPersistedRootCauses(customDb = db) {
  const q = query(collection(customDb, ROOT_CAUSES_COLLECTION), orderBy('updatedAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/**
 * Persists detected relationships, root-cause hypotheses, and recommendations.
 * Never overwrites administrator-verified decisions on existing root causes.
 */
export async function persistAnalysisResults(
  { relationships = [], rootCauses = [], recommendations = [] },
  user,
  customDb = db
) {
  const batch = writeBatch(customDb)

  for (const rel of relationships.slice(0, 150)) {
    const ref = doc(customDb, RELATIONSHIPS_COLLECTION, rel.id)
    batch.set(
      ref,
      {
        ...rel,
        analyzedBy: user?.uid || 'system',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    )
  }

  for (const rc of rootCauses.slice(0, 100)) {
    const ref = doc(customDb, ROOT_CAUSES_COLLECTION, rc.id)
    const existing = await getDoc(ref)
    if (existing.exists() && ['verified', 'rejected', 'resolved'].includes(existing.data().status)) {
      continue // Preserve verified administrator decisions
    }
    batch.set(
      ref,
      {
        ...rc,
        analyzedBy: user?.uid || 'system',
        updatedAt: serverTimestamp(),
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      },
      { merge: true }
    )
  }

  for (const rec of recommendations.slice(0, 100)) {
    const ref = doc(customDb, INTERVENTIONS_COLLECTION, rec.id)
    batch.set(
      ref,
      {
        ...rec,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    )
  }

  await batch.commit()
}

export async function reviewRootCauseHypothesis(
  rootCauseId,
  { status, notes, rejectionReason },
  user,
  customDb = db
) {
  if (status === 'rejected' && !rejectionReason?.trim()) {
    throw new Error('A written reason is required when rejecting a root-cause hypothesis.')
  }

  const ref = doc(customDb, ROOT_CAUSES_COLLECTION, rootCauseId)
  const snap = await getDoc(ref)
  if (!snap.exists()) {
    throw new Error('Root-cause record not found. Run analysis persistence first.')
  }

  const batch = writeBatch(customDb)
  batch.update(ref, {
    status,
    reviewedBy: user?.uid || 'unknown',
    reviewedByName: user?.name || user?.email || 'Administrator',
    reviewNotes: (notes || '').trim(),
    rejectionReason: (rejectionReason || '').trim(),
    updatedAt: serverTimestamp(),
  })

  const invRef = doc(collection(customDb, INVESTIGATIONS_COLLECTION))
  batch.set(invRef, {
    rootCauseId,
    fromStatus: snap.data().status || 'suggested',
    toStatus: status,
    notes: (rejectionReason || notes || '').trim(),
    reviewerUid: user?.uid || 'unknown',
    reviewerName: user?.name || user?.email || 'Administrator',
    createdAt: serverTimestamp(),
  })

  await batch.commit()
}
