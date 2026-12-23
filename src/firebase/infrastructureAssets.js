import {
  collection,
  doc,
  addDoc,
  getDocs,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  limit,
} from 'firebase/firestore'
import { db } from './services'
import {
  filterPublicAssetFields,
  filterPublicInspectionFields,
  generateAssetCode,
  generateQrCodeId,
  isValidAssetCode,
} from '@/utils/infrastructureQr'

export const ASSETS_COLLECTION = 'infrastructureAssets'
export const INSPECTIONS_COLLECTION = 'assetInspections'

export function subscribeInfrastructureAssets(onData, onError, customDb = db) {
  const q = query(collection(customDb, ASSETS_COLLECTION), orderBy('updatedAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )
}

export function subscribeAssetInspections(assetId, onData, onError, customDb = db) {
  if (!assetId) return () => {}
  const q = query(
    collection(customDb, INSPECTIONS_COLLECTION),
    where('assetId', '==', assetId),
    orderBy('inspectionDate', 'desc')
  )
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )
}

export async function getPublicAssetByCode(assetCode, customDb = db) {
  const normalized = String(assetCode || '').trim().toUpperCase()
  if (!isValidAssetCode(normalized)) {
    return { status: 'invalid_code', asset: null, inspections: [] }
  }

  const assetQuery = query(
    collection(customDb, ASSETS_COLLECTION),
    where('assetCode', '==', normalized),
    limit(1)
  )
  const snap = await getDocs(assetQuery)
  if (snap.empty) {
    return { status: 'not_found', asset: null, inspections: [] }
  }

  const raw = { id: snap.docs[0].id, ...snap.docs[0].data() }
  if (raw.qrCodeStatus === 'deactivated') {
    return { status: 'deactivated', asset: filterPublicAssetFields(raw), inspections: [] }
  }

  const inspQuery = query(
    collection(customDb, INSPECTIONS_COLLECTION),
    where('assetId', '==', raw.id),
    where('verificationStatus', '==', 'verified'),
    orderBy('inspectionDate', 'desc')
  )
  const inspSnap = await getDocs(inspQuery)
  const inspections = inspSnap.docs
    .map((d) => filterPublicInspectionFields({ id: d.id, ...d.data() }))
    .filter(Boolean)

  return {
    status: 'ok',
    asset: filterPublicAssetFields(raw),
    inspections,
  }
}

export async function createInfrastructureAsset(data, user, customDb = db) {
  const assetCode = (data.assetCode?.trim() || generateAssetCode()).toUpperCase()
  if (!isValidAssetCode(assetCode)) {
    throw new Error('Asset code must be 4–32 uppercase alphanumeric characters or hyphens.')
  }

  const payload = {
    assetCode,
    name: data.name.trim(),
    category: data.category,
    description: (data.description || '').trim(),
    location: (data.location || '').trim(),
    coordinates: data.coordinates || null,
    operationalStatus: data.operationalStatus || 'operational',
    installationDate: data.installationDate || null,
    qrCodeId: generateQrCodeId(),
    qrCodeStatus: 'active',
    createdBy: user?.uid || 'unknown',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  const ref = await addDoc(collection(customDb, ASSETS_COLLECTION), payload)
  return { id: ref.id, ...payload }
}

/**
 * Regenerates the QR identifier without creating a duplicate asset record.
 */
export async function regenerateAssetQrCode(assetId, user, customDb = db) {
  const newQrId = generateQrCodeId()
  await updateDoc(doc(customDb, ASSETS_COLLECTION, assetId), {
    qrCodeId: newQrId,
    qrCodeStatus: 'active',
    updatedBy: user?.uid || 'unknown',
    updatedAt: serverTimestamp(),
  })
  return newQrId
}

export async function setAssetQrStatus(assetId, qrCodeStatus, user, customDb = db) {
  await updateDoc(doc(customDb, ASSETS_COLLECTION, assetId), {
    qrCodeStatus,
    updatedBy: user?.uid || 'unknown',
    updatedAt: serverTimestamp(),
  })
}

export async function createAssetInspection(data, user, customDb = db) {
  if (!data.assetId) throw new Error('Asset ID is required.')
  const payload = {
    assetId: data.assetId,
    inspectionDate: data.inspectionDate || new Date().toISOString().slice(0, 10),
    condition: data.condition || 'not_assessed',
    operationalStatus: data.operationalStatus || 'operational',
    description: (data.description || '').trim(),
    findings: (data.findings || '').trim(),
    photographs: Array.isArray(data.photographs) ? data.photographs : [],
    verificationStatus: user?.role === 'admin' ? (data.verificationStatus || 'verified') : 'pending',
    inspectedBy: user?.uid || 'unknown',
    inspectedByName: user?.name || user?.email || 'Municipal Official',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  const ref = await addDoc(collection(customDb, INSPECTIONS_COLLECTION), payload)
  return { id: ref.id, ...payload }
}

export async function updateInspectionVerification(inspectionId, verificationStatus, user, customDb = db) {
  await updateDoc(doc(customDb, INSPECTIONS_COLLECTION, inspectionId), {
    verificationStatus,
    verifiedBy: user?.uid || 'unknown',
    updatedAt: serverTimestamp(),
  })
}
