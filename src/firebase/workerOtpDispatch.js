import { doc, collection, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from './services'
import { addNotificationToBatch } from './notifications'
import { buildComplaintEvent } from './complaintEvents'

/**
 * Generates a unique URL-safe workOrderToken.
 */
export function generateWorkOrderToken() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '')
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
}

/**
 * Generates a 4-digit numeric completion OTP (1000-9999).
 */
export function generateCompletionOtp() {
  return String(Math.floor(1000 + Math.random() * 9000))
}

/**
 * Builds the mobile worker portal URL with token query param.
 */
export function buildWorkerPortalUrl({
  ticketId,
  workOrderToken,
  origin = typeof window !== 'undefined' ? window.location.origin : 'https://civicconnect.gov',
}) {
  const cleanOrigin = String(origin || 'https://civicconnect.gov').replace(/\/+$/, '')
  return `${cleanOrigin}/worker/${encodeURIComponent(ticketId)}?token=${encodeURIComponent(workOrderToken)}`
}

/**
 * Normalizes an Indian mobile number and builds a `https://wa.me/91...` share link.
 */
export function buildWhatsAppShareUrl({
  phone = '',
  complaintId = '',
  title = 'Civic Issue',
  address = '',
  workOrderUrl,
}) {
  const digits = String(phone || '').replace(/\D/g, '')
  let targetPhone = digits
  if (digits.length === 10) {
    targetPhone = `91${digits}`
  } else if (digits.length === 11 && digits.startsWith('0')) {
    targetPhone = `91${digits.slice(1)}`
  } else if (!digits.startsWith('91') && digits.length > 0) {
    targetPhone = `91${digits}`
  }

  const lines = [
    `CivicConnect Work Order: ${complaintId}`,
    `Issue: ${title}`,
    address ? `Location: ${address}` : null,
    `Open Work Order & Upload Proof: ${workOrderUrl}`,
  ].filter(Boolean)

  const base = targetPhone ? `https://wa.me/${targetPhone}` : 'https://wa.me/91'
  return `${base}?text=${encodeURIComponent(lines.join('\n'))}`
}

/**
 * Dispatches a field worker with a unique `workOrderToken` and 4-digit `completionOtp`.
 */
export async function dispatchWorkerWithOtp(
  { ticketId, workerName, workerPhone, adminUid = null, origin },
  customDb = db
) {
  if (!ticketId) throw new Error('ticketId is required')
  if (!String(workerName || '').trim()) throw new Error('Worker name is required')
  if (!String(workerPhone || '').trim()) throw new Error('Worker phone number is required')

  const workOrderToken = generateWorkOrderToken()
  const completionOtp = generateCompletionOtp()
  const workOrderUrl = buildWorkerPortalUrl({ ticketId, workOrderToken, origin })
  const issueRef = doc(customDb, 'issues', ticketId)

  let complaintSnapshotData = null

  await runTransaction(customDb, async (transaction) => {
    const snap = await transaction.get(issueRef)
    if (!snap.exists()) {
      throw new Error('Complaint ticket not found')
    }
    const complaint = snap.data()
    complaintSnapshotData = complaint
    const prevStatus = complaint.status || 'Pending'
    const nextStatus =
      prevStatus === 'Pending' || prevStatus === 'Reopened' ? 'In Progress' : prevStatus

    transaction.update(issueRef, {
      workOrderToken,
      completionOtp,
      assignedWorker: {
        name: String(workerName).trim(),
        phone: String(workerPhone).trim(),
        dispatchedAt: new Date().toISOString(),
        dispatchedBy: adminUid || null,
      },
      status: nextStatus,
      updatedAt: serverTimestamp(),
    })

    const eventRef = doc(collection(customDb, `issues/${ticketId}/events`))
    transaction.set(
      eventRef,
      buildComplaintEvent({
        actorUid: adminUid || 'admin',
        action: 'Worker dispatched with OTP work order',
        previousStatus: prevStatus,
        newStatus: nextStatus,
        remarks: `Dispatched to ${String(workerName).trim()} (${String(workerPhone).trim()})`,
      })
    )

    if (complaint.reportedBy) {
      addNotificationToBatch(
        transaction,
        {
          recipientUid: complaint.reportedBy,
          recipientRole: 'citizen',
          senderUid: adminUid || 'admin',
          issueId: complaint.complaintId || ticketId,
          type: 'worker_dispatched',
          title: 'Field Technician Dispatched',
          message: `Technician ${String(workerName).trim()} has been dispatched. Share completion OTP ${completionOtp} upon verified resolution.`,
        },
        customDb
      )
    }
  })

  const whatsappUrl = buildWhatsAppShareUrl({
    phone: workerPhone,
    complaintId: complaintSnapshotData?.complaintId || ticketId,
    title: complaintSnapshotData?.title || 'Civic Issue',
    address: complaintSnapshotData?.address || '',
    workOrderUrl,
  })

  return {
    workOrderToken,
    completionOtp,
    workOrderUrl,
    whatsappUrl,
  }
}

/**
 * Fetches a ticket for the `/worker/:ticketId?token=...` portal and validates its token.
 */
export async function fetchWorkerTicket(ticketId, token, customDb = db) {
  if (!ticketId || !token) {
    throw new Error('Missing ticket ID or work-order token.')
  }
  const snap = await getDoc(doc(customDb, 'issues', ticketId))
  if (!snap.exists()) {
    throw new Error('Work order ticket not found.')
  }
  const data = snap.data()
  if (!data.workOrderToken || data.workOrderToken !== token) {
    throw new Error('Invalid or expired work-order token.')
  }
  return { id: snap.id, ...data }
}

/**
 * Completes a worker proof-of-work submission.
 * Transitions the ticket to `Resolved` ONLY when the technician enters the citizen's
 * 4-digit OTP OR uploads geo-verified photo proof.
 */
export async function completeWorkerProofOfWork(
  {
    ticketId,
    token,
    enteredOtp = '',
    beforeUpload = null,
    afterUpload = null,
    geoCoords = null,
    notes = '',
  },
  customDb = db
) {
  if (!ticketId || !token) {
    throw new Error('Missing ticket ID or work-order token.')
  }

  const cleanOtp = String(enteredOtp || '').trim()
  const hasGeoVerifiedPhoto = Boolean(
    afterUpload?.downloadUrl &&
    geoCoords &&
    Number.isFinite(Number(geoCoords.latitude)) &&
    Number.isFinite(Number(geoCoords.longitude))
  )

  const issueRef = doc(customDb, 'issues', ticketId)

  return runTransaction(customDb, async (transaction) => {
    const snap = await transaction.get(issueRef)
    if (!snap.exists()) {
      throw new Error('Work order ticket not found.')
    }
    const complaint = snap.data()
    if (!complaint.workOrderToken || complaint.workOrderToken !== token) {
      throw new Error('Unauthorized: work-order token mismatch.')
    }

    const otpMatched = Boolean(
      cleanOtp && complaint.completionOtp && cleanOtp === String(complaint.completionOtp)
    )

    if (!otpMatched && !hasGeoVerifiedPhoto) {
      throw new Error(
        'Enter the valid 4-digit citizen completion OTP OR upload a geo-verified after photo to mark this ticket Resolved.'
      )
    }

    const prevStatus = complaint.status || 'In Progress'
    const now = serverTimestamp()
    const cleanNotes =
      String(notes || '').trim() ||
      (otpMatched
        ? 'Resolved by field technician with citizen OTP verification.'
        : 'Resolved by field technician with geo-verified photo proof.')

    const updates = {
      status: 'Resolved',
      resolvedAt: now,
      updatedAt: now,
      resolutionNotes: cleanNotes,
      otpVerified: otpMatched,
      workerVerificationMethod: otpMatched ? 'otp' : 'geo_photo',
      ...(beforeUpload ? { workerBeforePhoto: beforeUpload } : {}),
      ...(afterUpload
        ? {
            workerAfterPhoto: afterUpload,
            resolutionProof: afterUpload,
            resolutionPhotos: [afterUpload.downloadUrl],
          }
        : {}),
      ...(geoCoords ? { workerResolutionGeo: geoCoords } : {}),
    }

    transaction.update(issueRef, updates)

    const eventRef = doc(collection(customDb, `issues/${ticketId}/events`))
    transaction.set(
      eventRef,
      buildComplaintEvent({
        actorUid: complaint.assignedWorker?.name || 'field-worker',
        action: 'Resolved via Field Worker Proof-of-Work',
        previousStatus: prevStatus,
        newStatus: 'Resolved',
        remarks: cleanNotes,
      })
    )

    if (complaint.reportedBy) {
      addNotificationToBatch(
        transaction,
        {
          recipientUid: complaint.reportedBy,
          recipientRole: 'citizen',
          senderUid: 'field-worker',
          issueId: complaint.complaintId || ticketId,
          type: 'status_update',
          title: 'Issue Resolved by Field Technician',
          message: cleanNotes,
        },
        customDb
      )
    }

    return {
      success: true,
      otpVerified: otpMatched,
      geoVerified: hasGeoVerifiedPhoto,
    }
  })
}
