import {
  collection,
  doc,
  getDocs,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { db } from './services'
import { validateNewDependency } from '@/utils/dependencyGraph'
import { addComplaintEventToBatch } from './complaintEvents'

const COLLECTION = 'complaintDependencies'

export async function addComplaintDependency(dependency, actorUid, customDb = db) {
  const existingSnap = await getDocs(collection(customDb, COLLECTION))
  const existingEdges = existingSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
  const check = validateNewDependency(existingEdges, dependency)
  if (!check.valid) {
    const err = new Error(check.error)
    err.code = check.code
    throw err
  }

  const payload = {
    sourceId: dependency.sourceId,
    sourceKind: dependency.sourceKind || 'complaint',
    targetId: dependency.targetId,
    targetKind: dependency.targetKind || 'complaint',
    type: dependency.type,
    note: String(dependency.note || '').trim(),
    createdBy: actorUid || null,
    createdAt: serverTimestamp(),
  }

  const ref = await addDoc(collection(customDb, COLLECTION), payload)
  const batch = writeBatch(customDb)
  addComplaintEventToBatch(batch, dependency.sourceId, {
    actorUid: actorUid || 'system',
    action: 'Dependency added',
    remarks: `${dependency.type} -> ${dependency.targetId}`,
  })
  await batch.commit().catch(() => {})
  return { id: ref.id, ...payload }
}

export async function removeComplaintDependency(dependencyId, sourceId, actorUid, customDb = db) {
  if (!dependencyId) throw new Error('Dependency ID is required.')
  await deleteDoc(doc(customDb, COLLECTION, dependencyId))
  if (sourceId) {
    const batch = writeBatch(customDb)
    addComplaintEventToBatch(batch, sourceId, {
      actorUid: actorUid || 'system',
      action: 'Dependency removed',
      remarks: `Removed dependency ${dependencyId}.`,
    })
    await batch.commit().catch(() => {})
  }
}

export function subscribeComplaintDependencies(onData, onError, customDb = db) {
  const q = query(collection(customDb, COLLECTION))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}
