import { collection, doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore'
import { auth, db, ensureAppCheckToken } from './services'
import { computeSlaDeadlineTimestamp, getSlaHoursForCategory } from '@/config/slaRules'
import { sanitizeText, sanitizeMarkdown } from '@/utils/sanitize'
import { encodeGeohash, getGeohashPrefixes, parseCoordinates } from '@/utils/geo'
import { getWardById } from '@/utils/wardBoundaries'
import { resolveJurisdictionRouting } from './wardRouting'
import { stageGlobalStatsCreate } from './globalStats'
import { assertReportCooldownElapsed, writeReportRateLimit } from './reportRateLimit'
import { allocateComplaintId } from './complaintId'
import { addComplaintEventToBatch } from './complaintEvents'
import { addNotificationToBatch } from './notifications'
import { uploadComplaintPhoto, uploadComplaintAudio, deleteComplaintEvidence } from './storage'

export function prepareComplaint(input) {
  const title = sanitizeText(input.title)
  const description = sanitizeMarkdown(input.description)
  const address = sanitizeText(input.address)
  const category = sanitizeText(input.category)
  if (!title || !description || !address || !category) return null
  return { ...input, title, description, address, category, originalTitle: title, originalDescription: description }
}

export function checkSubmissionSession(session, userId) {
  if (!session || session.uid !== userId || auth.currentUser !== session) {
    throw new Error('Your sign-in session changed before the complaint could sync')
  }
}

export async function translateReport(complaint) {
  if (!complaint.sourceLanguage) return {}
  try {
    const { translateComplaint } = await import('./translation')
    return await translateComplaint({
      title: complaint.title,
      description: complaint.description,
      sourceLanguage: complaint.sourceLanguage,
      targetLanguage: 'en',
    })
  } catch (error) {
    console.warn('Translation skipped; saving original complaint.', error)
    return {}
  }
}

export function normalizePhotoFile(complaint) {
  const photo = complaint?.photoFile || complaint?.photoBlob
  if (!photo) return null

  const name = photo.name || complaint?.photoName || 'evidence.jpg'
  const type = photo.type || complaint?.photoType || photo.blob?.type || 'image/jpeg'
  const blob = photo.blob || photo

  if (typeof File !== 'undefined') {
    if (photo instanceof File && photo.name) {
      return photo
    }
    try {
      return new File([blob], name, { type })
    } catch {
      // Continue to fallback
    }
  }

  if (!blob.name) {
    try {
      Object.defineProperty(blob, 'name', { value: name, configurable: true, writable: true })
    } catch {}
  }
  if (!blob.type) {
    try {
      Object.defineProperty(blob, 'type', { value: type, configurable: true, writable: true })
    } catch {}
  }
  return blob
}

export function normalizeAudioBlob(complaint) {
  const audio = complaint?.audioBlob || complaint?.audioFile || complaint?.voiceNote?.blob
  if (!audio) return null

  const type = audio.type || complaint?.audioMimeType || complaint?.audioContentType || 'audio/webm'
  const blob = audio.blob || audio

  if (typeof Blob !== 'undefined') {
    if (blob instanceof Blob && blob.type === type) {
      return blob
    }
    try {
      return new Blob([blob], { type })
    } catch {
      // Continue to fallback
    }
  }

  if (!blob.type) {
    try {
      Object.defineProperty(blob, 'type', { value: type, configurable: true, writable: true })
    } catch {}
  }
  return blob
}

export async function cleanEvidence(paths, deleteEvidence = deleteComplaintEvidence) {
  let pending = paths
  for (let attempt = 0; attempt < 3 && pending.length > 0; attempt++) {
    try {
      const results = await deleteEvidence(pending)
      pending = Array.isArray(results)
        ? pending.filter((_, index) =>
            results[index]?.status === 'rejected' || results[index]?.value === false
          )
        : []
    } catch {
      // Retry transient Storage errors. Deleting an already absent object is safe.
    }
  }
  if (pending.length > 0) console.warn('Could not clean up complaint evidence:', pending)
  return pending
}

export async function uploadEvidence(complaint, issueId, session, paths, options = {}) {
  const { uploadPhoto = uploadComplaintPhoto, uploadAudio = uploadComplaintAudio, attemptId, onProgress } = options
  const photo = normalizePhotoFile(complaint)
  const audio = normalizeAudioBlob(complaint)
  const check = () => checkSubmissionSession(session, complaint.userId)
  check()
  const photoUpload = photo ? await uploadPhoto(photo, issueId, undefined, attemptId || onProgress) : null
  if (photoUpload?.path) paths.push(photoUpload.path)
  check()
  const duration = complaint.audioDuration ?? complaint.voiceNote?.durationSeconds ?? 0
  const audioUpload = audio ? await uploadAudio(audio, issueId, duration, undefined, attemptId) : null
  if (audioUpload?.path) paths.push(audioUpload.path)
  check()

  return {
    imageUrl: photoUpload?.downloadUrl || null,
    photos: photoUpload ? [photoUpload] : [],
    audioNote: audioUpload ? {
      url: audioUpload.downloadUrl,
      path: audioUpload.path,
      filename: audioUpload.filename,
      durationSeconds: audioUpload.durationSeconds,
      contentType: audioUpload.contentType,
      ...(complaint.transcript ? { transcript: complaint.transcript } : {}),
      ...(complaint.speechLanguage ? { speechLanguage: complaint.speechLanguage } : {}),
    } : null,
  }
}

// The caller performs replay checks before staging any creation writes.
export async function stageComplaint(transaction, issueRef, complaint, session, evidence, translation = {}) {
  const { userId, sourceLanguage = 'auto', idempotencyKey } = complaint
  const rateLimitRef = doc(db, 'reportRateLimits', userId)
  const rateLimit = await transaction.get(rateLimitRef)
  assertReportCooldownElapsed(rateLimit.exists() ? rateLimit.data()?.lastSubmittedAt : null)
  const complaintId = await allocateComplaintId(transaction)
  checkSubmissionSession(session, userId)
  writeReportRateLimit(transaction, rateLimitRef)

  const coords = parseCoordinates(complaint)
  const geohash = coords ? encodeGeohash(coords.lat, coords.lng, 7) : null
  const jurisdiction = resolveJurisdictionRouting({
    latitude: coords?.lat,
    longitude: coords?.lng,
    selectedZone: complaint.zoneName || complaint.selectedZone || null,
    category: complaint.category,
  })
  const ward = jurisdiction.wardId ? jurisdiction : complaint.wardId && getWardById(complaint.wardId)
  const issueData = {
    complaintId,
    ...(idempotencyKey ? { version: 1, appliedIdempotencyKeys: [idempotencyKey] } : {}),
    ...(complaint.localReceiptId ? { localReceiptId: complaint.localReceiptId } : {}),
    title: complaint.title,
    description: complaint.description,
    originalTitle: complaint.title,
    originalDescription: complaint.description,
    sourceLanguage,
    detectedLanguage: translation.detectedLanguage || (sourceLanguage === 'auto' ? null : sourceLanguage),
    translatedTitle: translation.status === 'translated' ? translation.translatedTitle : null,
    translatedDescription: translation.status === 'translated' ? translation.translatedDescription : null,
    translatedLanguage: translation.translatedLanguage || 'en',
    translationStatus: translation.status || 'unavailable',
    translationProvider: translation.provider || null,
    category: complaint.category,
    address: complaint.address,
    latitude: coords?.lat ?? null,
    longitude: coords?.lng ?? null,
    ...(geohash ? { geohash, geohashPrefixes: getGeohashPrefixes(geohash, 4) } : {}),
    ...(ward ? { wardId: ward.wardId, ward: ward.wardId, wardName: ward.wardName, zoneName: ward.zoneName } : {}),
    jurisdictionMismatch: jurisdiction.jurisdictionMismatch,
    ...(jurisdiction.auditRemark ? { jurisdictionAuditRemark: jurisdiction.auditRemark } : {}),
    status: 'Pending',
    department: '',
    severity: complaint.severity || 'Medium',
    priority: complaint.priority || complaint.severity || 'Medium',
    aiTriage: complaint.aiTriage || null,
    reportedBy: userId,
    ...evidence,
    endorsedBy: [],
    endorsementCount: 0,
    upvotesCount: 0,
    upvotedBy: [],
    slaDeadline: computeSlaDeadlineTimestamp(complaint.category),
    slaTargetHours: getSlaHoursForCategory(complaint.category),
    isEscalated: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  transaction.set(issueRef, issueData)
  stageGlobalStatsCreate(transaction, issueData, db, complaint.localId || issueRef.id)
  addComplaintEventToBatch(transaction, complaint.localId || issueRef.id, {
    actorUid: userId,
    action: 'Complaint submitted',
    previousStatus: null,
    newStatus: 'Pending',
    remarks: complaint.description.slice(0, 1000),
  })
  addNotificationToBatch(transaction, {
    recipientRole: 'admin',
    senderUid: userId,
    issueId: complaintId,
    type: 'new_complaint',
    title: 'New Complaint Submitted',
    message: 'A citizen has submitted a new complaint.',
  })
  return complaintId
}

export async function submitOnlineComplaint(complaint, onProgress) {
  const session = auth.currentUser
  checkSubmissionSession(session, complaint.userId)
  await ensureAppCheckToken()
  const limit = await getDocFromServer(doc(db, 'reportRateLimits', complaint.userId))
  assertReportCooldownElapsed(limit.exists() ? limit.data()?.lastSubmittedAt : null)
  const translation = await translateReport(complaint)
  const issueRef = doc(collection(db, 'issues'))
  const paths = []
  try {
    const evidence = await uploadEvidence(complaint, issueRef.id, session, paths, { onProgress })
    const complaintId = await runTransaction(db, transaction =>
      stageComplaint(transaction, issueRef, complaint, session, evidence, translation)
    )
    return { issueId: issueRef.id, complaintId }
  } catch (error) {
    if (paths.length) await cleanEvidence(paths)
    throw error
  }
}
