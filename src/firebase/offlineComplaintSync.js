import {
  collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, orderBy, query,
  runTransaction, serverTimestamp, startAt, where,
} from 'firebase/firestore'
import { auth, db, ensureAppCheckToken } from './services'
import { addComplaintEventToBatch } from './complaintEvents'
import { deleteComplaintEvidence, listComplaintAttemptEvidence } from './storage'
import { applyOptimisticMutation, generateIdempotencyKey } from '@/utils/offlineConcurrency'
import {
  checkSubmissionSession, cleanEvidence, prepareComplaint, stageComplaint, translateReport, uploadEvidence,
} from './complaintSubmission'

export { normalizePhotoFile, normalizeAudioBlob } from './complaintSubmission'

// A returned path is only safe to delete when it belongs to this invocation.
// Keeping the attempt marker in the filename preserves the existing Storage rules.
export function ownedEvidencePaths(paths, localId, attemptId) {
  const marker = `attempt-${attemptId}-`
  return paths.filter(path =>
    typeof path === 'string' &&
    ['complaint-photos', 'complaint-audio'].some(root =>
      path.startsWith(`${root}/${localId}/${marker}`) &&
      !path.slice(`${root}/${localId}/`.length).includes('/')
    )
  )
}

function referencedEvidencePaths(issue) {
  return new Set([
    ...(Array.isArray(issue?.photos) ? issue.photos.map(photo => photo?.path) : []),
    issue?.audioNote?.path,
  ].filter(Boolean))
}

export function syncOfflineComplaint(complaint, session, options = {}) {
  const { localId, userId } = complaint
  const operationType = String(complaint?.operationType || 'create').toLowerCase()
  if (!['create', 'update'].includes(operationType)) throw new Error('Unsupported offline operation')
  const targetIssueId = complaint?.targetIssueId || complaint?.issueId || localId
  const issueRef = doc(db, 'issues', localId)
  const receiptRef = doc(db, 'users', userId, 'offlineComplaintReceipts', localId)
  const idempotencyKey =
    complaint?.idempotencyKey || generateIdempotencyKey(localId, operationType)
  const expectedVersion = Number.isInteger(Number(complaint?.expectedVersion))
    ? Number(complaint.expectedVersion)
    : 1
  const deleteEvidence = options.deleteEvidence || deleteComplaintEvidence
  const listAttemptEvidence = options.listAttemptEvidence || listComplaintAttemptEvidence
  const previousAttempts = Array.isArray(complaint.evidenceAttemptIds)
    ? [...new Set(complaint.evidenceAttemptIds)]
    : []

  const assertCurrentSession = () => checkSubmissionSession(session, userId)

  assertCurrentSession()

  return (async () => {
    const attemptId = crypto.randomUUID()
    const uploadedArtifacts = []
    let evidence
    let translation

    async function reconcileAttempts(currentPaths = []) {
      const candidates = [...ownedEvidencePaths(currentPaths, localId, attemptId)]
      for (const previousId of previousAttempts) {
        if (typeof previousId !== 'string' || !/^[\w-]{1,64}$/.test(previousId)) continue
        const listed = await listAttemptEvidence(localId, previousId)
        candidates.push(...ownedEvidencePaths(listed, localId, previousId))
      }
      if (candidates.length === 0) return
      assertCurrentSession()
      const winner = await getDocFromServer(issueRef)
      assertCurrentSession()
      const data = winner.exists() ? winner.data?.() : null
      if (data?.reportedBy !== userId) throw new Error('Winning complaint evidence could not be verified')
      const referenced = referencedEvidencePaths(data)
      const unused = [...new Set(candidates)].filter(path => !referenced.has(path))
      const pending = await cleanEvidence(unused, deleteEvidence)
      if (pending.length > 0) throw new Error('Complaint evidence cleanup is pending retry')
    }

    try {
      await ensureAppCheckToken()

      // A durable receipt means this queue item was already committed. Do not
      // upload another copy merely to discover the receipt in a transaction.
      const existingReceipt = await getDocFromServer(receiptRef)
      assertCurrentSession()
      if (existingReceipt.exists()) {
        await reconcileAttempts()
        return
      }

      if (operationType === 'create') {
        complaint = prepareComplaint({ ...complaint, idempotencyKey })
        if (!complaint) throw new Error('Missing required complaint fields')
        translation = await translateReport(complaint)
        if (complaint.photoFile || complaint.photoBlob || complaint.audioBlob || complaint.audioFile || complaint.voiceNote?.blob) {
          const recorded = await options.recordAttempt?.(attemptId)
          if (recorded === false) throw new Error('Offline evidence attempt could not be saved')
        }
        evidence = await uploadEvidence(complaint, localId, session, uploadedArtifacts, { ...options, attemptId })
      }
    } catch (uploadError) {
      if (uploadedArtifacts.length > 0) {
        try {
          await cleanEvidence(uploadedArtifacts, deleteEvidence)
        } catch (cleanupErr) {
          console.warn('Failed to clean up uploaded evidence after upload failure:', cleanupErr)
        }
      }
      throw uploadError
    }

    let transactionSucceeded = false
    let replayedReceipt = false
    let result
    try {
      result = await runTransaction(db, async transaction => {
        replayedReceipt = false
        assertCurrentSession()
        const receipt = await transaction.get(receiptRef)
        assertCurrentSession()
        if (receipt.exists()) {
          replayedReceipt = true
          return
        }

        if (operationType === 'update') {
          const targetRef = doc(db, 'issues', targetIssueId)
          const currentSnapshot = await transaction.get(targetRef)
          assertCurrentSession()
          if (!currentSnapshot.exists()) {
            const conflict = new Error('The complaint no longer exists on the server.')
            conflict.code = 'VERSION_CONFLICT'
            conflict.expectedVersion = expectedVersion
            conflict.serverVersion = null
            conflict.serverSnapshot = null
            throw conflict
          }

          const currentIssue = currentSnapshot.data()
          const mutation = complaint?.mutation || complaint?.updates || {}
          const allowedMutationFields = new Set([
            'title', 'description', 'category', 'address',
            'latitude', 'longitude', 'imageUrl', 'photos', 'audioNote',
          ])
          const invalidFields = Object.keys(mutation).filter((field) => !allowedMutationFields.has(field))
          if (invalidFields.length > 0) {
            throw new Error(`Unsupported offline complaint update fields: ${invalidFields.join(', ')}`)
          }

          const result = applyOptimisticMutation(
            currentIssue,
            mutation,
            { expectedVersion, idempotencyKey }
          )
          if (result.idempotentReplay) return

          transaction.update(targetRef, {
            ...mutation,
            version: result.document.version,
            appliedIdempotencyKeys: result.document.appliedIdempotencyKeys,
            updatedAt: serverTimestamp(),
          })
          addComplaintEventToBatch(transaction, targetIssueId, {
            actorUid: userId,
            action: 'Complaint edited offline',
            previousStatus: currentIssue.status || 'Pending',
            newStatus: currentIssue.status || 'Pending',
            remarks: 'Citizen edits synchronized from the offline queue.',
          })
          // The applied idempotency key on the issue makes replay a no-op;
          // do not create a create-only offline receipt for an update operation.
          return
        }

        // Older uploads have no receipt. Check the first owned document at or
        // after this ID, since the rules deny point reads of missing complaints.
        const legacy = await getDocsFromServer(query(collection(db, 'issues'),
          where('reportedBy', '==', userId), orderBy(documentId()), startAt(localId), limit(1)))
        assertCurrentSession()
        if (legacy.docs[0]?.id === localId) {
          const existingSnapshot = await transaction.get(issueRef)
          if (existingSnapshot.exists() && existingSnapshot.data()?.reportedBy === userId) {
            transaction.set(receiptRef, { createdAt: serverTimestamp() })
            replayedReceipt = true
            return
          }
        }

        await stageComplaint(transaction, issueRef, complaint, session, evidence, translation)
        transaction.set(receiptRef, { createdAt: serverTimestamp() })
      })
      transactionSucceeded = true
    } catch (error) {
      if (error.code === 'permission-denied') {
        // Rules can reject a losing concurrent commit as a receipt update before
        // the SDK retries. Confirm the winning upload before allowing cleanup.
        assertCurrentSession()
        const receipt = await getDocFromServer(receiptRef)
        assertCurrentSession()
        if (receipt.exists()) {
          transactionSucceeded = true
          replayedReceipt = true
        }
      }
      if (!transactionSucceeded && uploadedArtifacts.length > 0) {
        try {
          await cleanEvidence(uploadedArtifacts, deleteEvidence)
        } catch (cleanupErr) {
          console.warn('Failed to clean up uploaded evidence after transaction failure:', cleanupErr)
        }
      }
      if (!transactionSucceeded) throw error
    }
    // An unreadable winner or failed deletion keeps the queue item for retry.
    if (replayedReceipt || previousAttempts.length > 0) {
      await reconcileAttempts(replayedReceipt ? uploadedArtifacts : [])
    }
    return result
  })()
}
