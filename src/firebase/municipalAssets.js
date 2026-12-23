import {
  collection,
  doc,
  addDoc,
  updateDoc,
  onSnapshot,
  query,
  orderBy,
  arrayUnion,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { db } from './services'
import { generateAssetId, validateAssetInput } from '@/utils/municipalAssets'
import { addComplaintEventToBatch } from './complaintEvents'

const COLLECTION = 'municipalAssets'

export async function createMunicipalAsset(input, actorUid, customDb = db) {
  const validation = validateAssetInput(input)
  if (!validation.valid) {
    throw new Error(validation.error)
  }

  const payload = {
    assetId: input.assetId || generateAssetId(input.category),
    name: String(input.name).trim(),
    category: input.category,
    wardId: input.wardId || '',
    wardName: input.wardName || input.wardId || '',
    department: input.department || '',
    latitude: input.latitude !== '' && input.latitude != null ? Number(input.latitude) : null,
    longitude: input.longitude !== '' && input.longitude != null ? Number(input.longitude) : null,
    installationDate: input.installationDate || null,
    condition: input.condition || 'Good',
    status: input.status || 'Active',
    lastMaintenanceDate: input.lastMaintenanceDate || null,
    nextScheduledMaintenanceDate: input.nextScheduledMaintenanceDate || null,
    maintenanceIntervalDays: Number(input.maintenanceIntervalDays) || null,
    linkedComplaintIds: [],
    workOrderIds: [],
    repairHistory: [],
    createdBy: actorUid || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  const ref = await addDoc(collection(customDb, COLLECTION), payload)
  return { id: ref.id, ...payload }
}

export async function updateMunicipalAsset(assetDocId, updates, actorUid, customDb = db) {
  if (!assetDocId) throw new Error('Asset ID is required.')
  const ref = doc(customDb, COLLECTION, assetDocId)
  await updateDoc(ref, {
    ...updates,
    updatedBy: actorUid || null,
    updatedAt: serverTimestamp(),
  })
}

export async function archiveMunicipalAsset(assetDocId, actorUid, customDb = db) {
  return updateMunicipalAsset(assetDocId, { status: 'Archived' }, actorUid, customDb)
}

export async function linkComplaintToAsset(assetDocId, complaintId, actorUid, customDb = db) {
  if (!assetDocId || !complaintId) {
    throw new Error('Both asset ID and complaint ID are required.')
  }
  const batch = writeBatch(customDb)
  batch.update(doc(customDb, COLLECTION, assetDocId), {
    linkedComplaintIds: arrayUnion(complaintId),
    updatedBy: actorUid || null,
    updatedAt: serverTimestamp(),
  })
  batch.update(doc(customDb, 'issues', complaintId), {
    assetId: assetDocId,
    updatedAt: serverTimestamp(),
  })
  addComplaintEventToBatch(batch, complaintId, {
    actorUid: actorUid || 'system',
    action: 'Linked to municipal asset',
    remarks: `Associated with asset ${assetDocId}.`,
  })
  await batch.commit()
}

export async function recordAssetMaintenance(assetDocId, entry, actorUid, customDb = db) {
  if (!assetDocId) throw new Error('Asset ID is required.')
  const dateIso = entry?.date || new Date().toISOString().slice(0, 10)
  const historyEntry = {
    date: dateIso,
    summary: String(entry?.summary || 'Scheduled maintenance completed').trim(),
    workOrderId: entry?.workOrderId || null,
    recordedBy: actorUid || null,
    recordedAt: new Date().toISOString(),
  }
  await updateDoc(doc(customDb, COLLECTION, assetDocId), {
    lastMaintenanceDate: dateIso,
    nextScheduledMaintenanceDate: entry?.nextScheduledMaintenanceDate || null,
    condition: entry?.condition || undefined,
    repairHistory: arrayUnion(historyEntry),
    updatedBy: actorUid || null,
    updatedAt: serverTimestamp(),
  })
}

export function subscribeMunicipalAssets(onData, onError, customDb = db) {
  const q = query(collection(customDb, COLLECTION), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}
