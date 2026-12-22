import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { db } from './services'
import { addNotificationToBatch } from './notifications'
import {
  DEFAULT_RISK_CONFIG,
  STATUSES_REQUIRING_REASON,
} from '@/config/undergroundUtilities'
import {
  buildConflictKey,
  detectSpatialConflicts,
  validateGeoJsonGeometry,
} from '@/utils/utilityGeospatial'

export const UTILITIES_COLLECTION = 'undergroundUtilities'
export const EXCAVATIONS_COLLECTION = 'excavationProjects'
export const CONFLICTS_COLLECTION = 'utilityConflicts'
export const CONFLICT_HISTORY_SUBCOLLECTION = 'history'
export const RISK_CONFIG_DOC_PATH = 'utilityConfig/riskSettings'

function generateCode(prefix) {
  const year = new Date().getFullYear()
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `${prefix}-${year}-${rand}`
}

function assertValidGeometry(geometry, label) {
  const result = validateGeoJsonGeometry(geometry)
  if (!result.valid) {
    throw new Error(`${label}: ${result.error}`)
  }
}

// ---------------------------------------------------------------------------
// Real-time Subscriptions
// ---------------------------------------------------------------------------

export function subscribeUtilities(onData, onError, customDb = db) {
  const q = query(collection(customDb, UTILITIES_COLLECTION), orderBy('updatedAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}

export function subscribeExcavations(onData, onError, customDb = db) {
  const q = query(collection(customDb, EXCAVATIONS_COLLECTION), orderBy('updatedAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}

export function subscribeConflicts(onData, onError, customDb = db) {
  const q = query(collection(customDb, CONFLICTS_COLLECTION), orderBy('updatedAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}

export function subscribeConflictHistory(conflictId, onData, onError, customDb = db) {
  if (!conflictId) return () => {}
  const q = query(
    collection(customDb, CONFLICTS_COLLECTION, conflictId, CONFLICT_HISTORY_SUBCOLLECTION),
    orderBy('createdAt', 'desc')
  )
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}

// ---------------------------------------------------------------------------
// Risk Configuration
// ---------------------------------------------------------------------------

export async function getRiskConfig(customDb = db) {
  const snap = await getDoc(doc(customDb, 'utilityConfig', 'riskSettings'))
  if (!snap.exists()) return { ...DEFAULT_RISK_CONFIG }
  return { ...DEFAULT_RISK_CONFIG, ...snap.data() }
}

export async function updateRiskConfig(config, user, customDb = db) {
  const payload = {
    safetyBufferMeters: Number(config.safetyBufferMeters ?? DEFAULT_RISK_CONFIG.safetyBufferMeters),
    highProximityMeters: Number(config.highProximityMeters ?? DEFAULT_RISK_CONFIG.highProximityMeters),
    depthClearanceMarginMeters: Number(
      config.depthClearanceMarginMeters ?? DEFAULT_RISK_CONFIG.depthClearanceMarginMeters
    ),
    lowProximityMeters: Number(config.lowProximityMeters ?? DEFAULT_RISK_CONFIG.lowProximityMeters),
    categoryBufferOverrides: {
      ...DEFAULT_RISK_CONFIG.categoryBufferOverrides,
      ...(config.categoryBufferOverrides || {}),
    },
    updatedBy: user?.uid || 'unknown',
    updatedByName: user?.name || user?.email || 'Admin',
    updatedAt: serverTimestamp(),
  }
  await setDoc(doc(customDb, 'utilityConfig', 'riskSettings'), payload, { merge: true })
  return payload
}

// ---------------------------------------------------------------------------
// Underground Utilities CRUD
// ---------------------------------------------------------------------------

export async function createUtility(data, user, customDb = db) {
  assertValidGeometry(data.geometry, 'Utility geometry')

  const utilityCode = data.utilityCode?.trim() || generateCode('UTL')
  const payload = {
    utilityCode,
    category: data.category,
    name: data.name.trim(),
    geometry: data.geometry,
    estimatedDepthMeters:
      data.estimatedDepthMeters === '' || data.estimatedDepthMeters === null || data.estimatedDepthMeters === undefined
        ? null
        : Number(data.estimatedDepthMeters),
    ownerDepartment: data.ownerDepartment.trim(),
    installationDate: data.installationDate || null,
    maintenanceInfo: (data.maintenanceInfo || '').trim(),
    verificationStatus: data.verificationStatus || 'unverified',
    createdBy: user?.uid || 'unknown',
    updatedBy: user?.uid || 'unknown',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  const ref = await addDoc(collection(customDb, UTILITIES_COLLECTION), payload)
  return { id: ref.id, ...payload }
}

export async function updateUtility(utilityId, data, user, customDb = db) {
  if (data.geometry) {
    assertValidGeometry(data.geometry, 'Utility geometry')
  }
  const payload = {
    ...data,
    estimatedDepthMeters:
      data.estimatedDepthMeters === '' || data.estimatedDepthMeters === null || data.estimatedDepthMeters === undefined
        ? null
        : Number(data.estimatedDepthMeters),
    updatedBy: user?.uid || 'unknown',
    updatedAt: serverTimestamp(),
  }
  await updateDoc(doc(customDb, UTILITIES_COLLECTION, utilityId), payload)
}

export async function deleteUtility(utilityId, customDb = db) {
  await deleteDoc(doc(customDb, UTILITIES_COLLECTION, utilityId))
}

// ---------------------------------------------------------------------------
// Excavation Projects CRUD + Automatic Conflict Analysis
// ---------------------------------------------------------------------------

export async function createExcavation(data, user, customDb = db) {
  assertValidGeometry(data.geometry, 'Excavation boundary')

  const excavationCode = data.excavationCode?.trim() || generateCode('EXC')
  const payload = {
    excavationCode,
    name: data.name.trim(),
    description: (data.description || '').trim(),
    purpose: (data.purpose || '').trim(),
    geometry: data.geometry,
    plannedDepthMeters:
      data.plannedDepthMeters === '' || data.plannedDepthMeters === null || data.plannedDepthMeters === undefined
        ? null
        : Number(data.plannedDepthMeters),
    department: data.department.trim(),
    contractor: (data.contractor || '').trim(),
    plannedStartDate: data.plannedStartDate || null,
    expectedCompletionDate: data.expectedCompletionDate || null,
    status: data.status || 'proposed',
    supportingDocuments: Array.isArray(data.supportingDocuments) ? data.supportingDocuments : [],
    createdBy: user?.uid || 'unknown',
    updatedBy: user?.uid || 'unknown',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  const ref = await addDoc(collection(customDb, EXCAVATIONS_COLLECTION), payload)
  const excavation = { id: ref.id, ...payload }

  // Run spatial conflict detection automatically on registration
  const analysisResult = await runConflictAnalysisForExcavation(excavation, user, customDb)
  return { excavation, analysisResult }
}

export async function updateExcavation(excavationId, data, user, customDb = db) {
  if (data.geometry) {
    assertValidGeometry(data.geometry, 'Excavation boundary')
  }
  const payload = {
    ...data,
    plannedDepthMeters:
      data.plannedDepthMeters === '' || data.plannedDepthMeters === null || data.plannedDepthMeters === undefined
        ? null
        : Number(data.plannedDepthMeters),
    updatedBy: user?.uid || 'unknown',
    updatedAt: serverTimestamp(),
  }
  await updateDoc(doc(customDb, EXCAVATIONS_COLLECTION, excavationId), payload)

  const snap = await getDoc(doc(customDb, EXCAVATIONS_COLLECTION, excavationId))
  if (snap.exists()) {
    return runConflictAnalysisForExcavation({ id: snap.id, ...snap.data() }, user, customDb)
  }
  return { detected: 0, created: 0, updated: 0 }
}

export async function deleteExcavation(excavationId, customDb = db) {
  await deleteDoc(doc(customDb, EXCAVATIONS_COLLECTION, excavationId))
}

// ---------------------------------------------------------------------------
// Spatial Conflict Detection & Deduplicated Persistence
// ---------------------------------------------------------------------------

export async function runConflictAnalysisForExcavation(excavation, user, customDb = db) {
  const [utilitiesSnap, existingConflictsSnap, riskConfig] = await Promise.all([
    getDocs(collection(customDb, UTILITIES_COLLECTION)),
    getDocs(
      query(
        collection(customDb, CONFLICTS_COLLECTION),
        where('excavationId', '==', excavation.id)
      )
    ),
    getRiskConfig(customDb),
  ])

  const utilities = utilitiesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
  const existingByKey = new Map()
  existingConflictsSnap.docs.forEach((d) => {
    const data = d.data()
    const key = data.conflictKey || buildConflictKey(data.excavationId, data.utilityId)
    existingByKey.set(key, { id: d.id, ...data })
  })

  const detected = detectSpatialConflicts(excavation, utilities, riskConfig)
  const batch = writeBatch(customDb)

  let created = 0
  let updated = 0

  for (const conflict of detected) {
    const existing = existingByKey.get(conflict.conflictKey)
    if (existing) {
      // Deterministic update avoids duplicate conflict documents
      const ref = doc(customDb, CONFLICTS_COLLECTION, existing.id)
      batch.update(ref, {
        ...conflict,
        status: existing.status || 'detected',
        updatedAt: serverTimestamp(),
      })
      updated += 1
    } else {
      const ref = doc(customDb, CONFLICTS_COLLECTION, conflict.conflictKey)
      batch.set(ref, {
        ...conflict,
        status: 'detected',
        investigationNotes: '',
        mitigationActions: '',
        resolutionReason: '',
        assignedTo: null,
        createdBy: user?.uid || 'system',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })

      const historyRef = doc(
        collection(customDb, CONFLICTS_COLLECTION, conflict.conflictKey, CONFLICT_HISTORY_SUBCOLLECTION)
      )
      batch.set(historyRef, {
        action: 'conflict_detected',
        fromStatus: null,
        toStatus: 'detected',
        note: `Automated spatial analysis detected ${conflict.riskLevel} risk conflict (${conflict.excavationCode} vs ${conflict.utilityCode}).`,
        actorUid: user?.uid || 'system',
        actorName: user?.name || user?.email || 'Spatial Engine',
        createdAt: serverTimestamp(),
      })

      // Notify municipal admins for critical and high risk conflicts
      if (conflict.riskLevel === 'critical' || conflict.riskLevel === 'high') {
        addNotificationToBatch(
          batch,
          {
            recipientRole: 'admin',
            senderUid: user?.uid || 'system',
            issueId: conflict.conflictKey,
            type: 'utility_conflict_detected',
            title: `${conflict.riskLevel.toUpperCase()} Utility Conflict Detected`,
            message: `Excavation ${conflict.excavationCode} (${conflict.excavationName}) may conflict with ${conflict.utilityName} (${conflict.utilityCode}).`,
            priority: conflict.riskLevel === 'critical' ? 'high' : 'medium',
          },
          customDb
        )
      }

      created += 1
    }
  }

  await batch.commit()
  return { detected: detected.length, created, updated }
}

// ---------------------------------------------------------------------------
// Investigation & Resolution Workflow
// ---------------------------------------------------------------------------

export async function updateConflictStatus(
  conflictId,
  { status, investigationNotes, mitigationActions, resolutionReason },
  user,
  customDb = db
) {
  if (STATUSES_REQUIRING_REASON.has(status) && !resolutionReason?.trim()) {
    throw new Error('A written explanation is required when clearing or dismissing a conflict.')
  }

  const ref = doc(customDb, CONFLICTS_COLLECTION, conflictId)
  const snap = await getDoc(ref)
  if (!snap.exists()) {
    throw new Error('Conflict record not found.')
  }

  const previous = snap.data()
  const batch = writeBatch(customDb)

  batch.update(ref, {
    status,
    investigationNotes:
      investigationNotes !== undefined ? investigationNotes.trim() : previous.investigationNotes || '',
    mitigationActions:
      mitigationActions !== undefined ? mitigationActions.trim() : previous.mitigationActions || '',
    resolutionReason:
      resolutionReason !== undefined ? resolutionReason.trim() : previous.resolutionReason || '',
    investigatedBy: user?.uid || 'unknown',
    investigatedByName: user?.name || user?.email || 'Municipal Officer',
    updatedAt: serverTimestamp(),
  })

  const historyRef = doc(
    collection(customDb, CONFLICTS_COLLECTION, conflictId, CONFLICT_HISTORY_SUBCOLLECTION)
  )
  batch.set(historyRef, {
    action: 'status_changed',
    fromStatus: previous.status || 'detected',
    toStatus: status,
    note: resolutionReason?.trim() || investigationNotes?.trim() || `Status updated to ${status}.`,
    mitigationActions: mitigationActions?.trim() || '',
    actorUid: user?.uid || 'unknown',
    actorName: user?.name || user?.email || 'Municipal Officer',
    createdAt: serverTimestamp(),
  })

  if (status === 'mitigation_required' || status === 'resolved' || status === 'cleared_after_inspection') {
    addNotificationToBatch(
      batch,
      {
        recipientRole: 'admin',
        senderUid: user?.uid || 'unknown',
        issueId: conflictId,
        type: 'utility_conflict_updated',
        title: `Conflict ${status.replaceAll('_', ' ')}: ${previous.excavationCode}`,
        message: `${previous.utilityName} (${previous.utilityCode}) conflict status changed to ${status.replaceAll('_', ' ')}.`,
      },
      customDb
    )
  }

  await batch.commit()
}
