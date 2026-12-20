import {
  collection,
  doc,
  addDoc,
  getDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  increment,
  runTransaction,
} from 'firebase/firestore'
import { db } from './services'
import { addNotificationToBatch } from './notifications'

export const BARRIERS_COLLECTION = 'accessibilityBarriers'
export const BARRIER_HISTORY_SUBCOLLECTION = 'history'

function generateBarrierCode() {
  const year = new Date().getFullYear()
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `ACC-${year}-${rand}`
}

export function subscribeAccessibilityBarriers(onData, onError, customDb = db) {
  const q = query(collection(customDb, BARRIERS_COLLECTION), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    onError
  )
}

export function subscribeBarrierHistory(barrierId, onData, onError, customDb = db) {
  if (!barrierId) return () => {}
  const q = query(
    collection(customDb, BARRIERS_COLLECTION, barrierId, BARRIER_HISTORY_SUBCOLLECTION),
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

export async function createAccessibilityBarrier(data, user, customDb = db) {
  if (!user?.uid) {
    throw new Error('You must be signed in to report an accessibility barrier.')
  }
  const lat = Number(data.location?.latitude)
  const lng = Number(data.location?.longitude)
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error('Please select a valid geographical location on the map or via GPS.')
  }

  const batch = writeBatch(customDb)
  const barrierRef = doc(collection(customDb, BARRIERS_COLLECTION))
  const reportCode = generateBarrierCode()

  const payload = {
    reportCode,
    category: data.category,
    title: data.title.trim(),
    description: (data.description || '').trim(),
    location: { latitude: lat, longitude: lng },
    address: (data.address || '').trim(),
    ward: (data.ward || '').trim(),
    severity: data.severity || 'medium',
    verificationStatus: 'pending',
    resolutionStatus: 'reported',
    images: Array.isArray(data.images) ? data.images : [],
    communityConfirmations: 0,
    communityRemovalReports: 0,
    communityFlags: 0,
    reportedBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  batch.set(barrierRef, payload)

  const historyRef = doc(collection(customDb, BARRIERS_COLLECTION, barrierRef.id, BARRIER_HISTORY_SUBCOLLECTION))
  batch.set(historyRef, {
    action: 'reported',
    fromStatus: null,
    toStatus: 'reported',
    note: `Accessibility barrier reported (${data.category}).`,
    actorUid: user.uid,
    actorRole: user.role || 'citizen',
    createdAt: serverTimestamp(),
  })

  addNotificationToBatch(
    batch,
    {
      recipientRole: 'admin',
      senderUid: user.uid,
      issueId: barrierRef.id,
      type: 'accessibility_barrier_reported',
      title: `New Accessibility Barrier: ${reportCode}`,
      message: `${payload.title} (${payload.severity} severity) was reported and is awaiting verification.`,
      priority: payload.severity === 'critical' ? 'high' : 'medium',
    },
    customDb
  )

  await batch.commit()
  return { id: barrierRef.id, ...payload }
}

/**
 * Community feedback action.
 * Never grants official municipal verification — only updates community signals
 * and optionally flags the record for revalidation.
 */
export async function submitCommunityFeedback(barrierId, actionType, note, user, customDb = db) {
  if (!user?.uid) {
    throw new Error('You must be signed in to submit community verification feedback.')
  }
  const ref = doc(customDb, BARRIERS_COLLECTION, barrierId)

  await runTransaction(customDb, async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists()) {
      throw new Error('Barrier report not found.')
    }

    const updates = { updatedAt: serverTimestamp() }
    if (actionType === 'confirm_exists') {
      updates.communityConfirmations = increment(1)
    } else if (actionType === 'report_removed') {
      updates.communityRemovalReports = increment(1)
    } else if (actionType === 'flag_incorrect') {
      updates.communityFlags = increment(1)
    } else {
      throw new Error('Unsupported community feedback action.')
    }

    tx.update(ref, updates)

    const historyRef = doc(collection(customDb, BARRIERS_COLLECTION, barrierId, BARRIER_HISTORY_SUBCOLLECTION))
    tx.set(historyRef, {
      action: actionType,
      note: (note || '').trim() || `Citizen submitted: ${actionType.replaceAll('_', ' ')}.`,
      actorUid: user.uid,
      actorRole: user.role || 'citizen',
      createdAt: serverTimestamp(),
    })
  })
}

/**
 * Official municipal verification / status update (admin & officer only).
 */
export async function updateBarrierOfficialStatus(
  barrierId,
  { verificationStatus, resolutionStatus, severity, note },
  user,
  customDb = db
) {
  if (!user?.uid) throw new Error('Authentication required.')
  if (
    (verificationStatus === 'rejected' || resolutionStatus === 'rejected') &&
    !note?.trim()
  ) {
    throw new Error('An explanation is required when rejecting an accessibility barrier report.')
  }

  const ref = doc(customDb, BARRIERS_COLLECTION, barrierId)
  const snap = await getDoc(ref)
  if (!snap.exists()) throw new Error('Barrier report not found.')
  const previous = snap.data()

  const batch = writeBatch(customDb)
  const updates = {
    updatedAt: serverTimestamp(),
    reviewedBy: user.uid,
  }
  if (verificationStatus) updates.verificationStatus = verificationStatus
  if (resolutionStatus) updates.resolutionStatus = resolutionStatus
  if (severity) updates.severity = severity
  if (note?.trim()) updates.inspectionNote = note.trim()

  batch.update(ref, updates)

  const historyRef = doc(collection(customDb, BARRIERS_COLLECTION, barrierId, BARRIER_HISTORY_SUBCOLLECTION))
  batch.set(historyRef, {
    action: 'municipal_review',
    fromStatus: previous.resolutionStatus || 'reported',
    toStatus: resolutionStatus || previous.resolutionStatus,
    note: note?.trim() || `Updated status to ${resolutionStatus || previous.resolutionStatus}.`,
    actorUid: user.uid,
    actorRole: user.role || 'admin',
    createdAt: serverTimestamp(),
  })

  if (previous.reportedBy && previous.reportedBy !== user.uid) {
    addNotificationToBatch(
      batch,
      {
        recipientUid: previous.reportedBy,
        recipientRole: 'citizen',
        senderUid: user.uid,
        issueId: barrierId,
        type: 'accessibility_barrier_updated',
        title: `Barrier Update: ${previous.reportCode || previous.title}`,
        message: `Your accessibility report status is now ${(resolutionStatus || previous.resolutionStatus).replaceAll('_', ' ')}.`,
      },
      customDb
    )
  }

  await batch.commit()
}

export async function addBarrierImageUrl(barrierId, url, customDb = db) {
  const ref = doc(customDb, BARRIERS_COLLECTION, barrierId)
  await addDoc(collection(customDb, BARRIERS_COLLECTION, barrierId, 'evidence'), {
    url,
    createdAt: serverTimestamp(),
  })
  return ref
}
