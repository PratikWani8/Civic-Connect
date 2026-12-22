import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore'
import { deleteObject, ref, uploadBytes } from 'firebase/storage'
import { auth, db, storage } from './services'
import { validateComplaintAudio, validateComplaintPhoto } from './storage'
import { sanitizeMarkdown } from '@/utils/sanitize'

export const FEEDBACK_TAGS = ['Prompt', 'Clean Work', 'Delayed', 'Incomplete']
const MAX_VOICE_SIZE_BYTES = 5 * 1024 * 1024

export function assertFeedbackEligible(issue, uid) {
  if (!uid || issue?.reportedBy !== uid) throw new Error('Only the citizen who reported this issue can leave feedback.')
  if (issue.status !== 'Resolved') throw new Error('Feedback is available once the issue is resolved.')
  if (issue.feedback) throw new Error('Feedback has already been submitted.')
}

export async function submitResolutionFeedback(id, { rating, tags, comment, photo, voice }) {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error('Sign in to leave feedback.')
  if (![1, 3, 5].includes(rating)) throw new Error('Choose a satisfaction rating.')
  if (!Array.isArray(tags) || tags.some((tag) => !FEEDBACK_TAGS.includes(tag)) ||
      new Set(tags).size !== tags.length) throw new Error('Choose valid feedback tags.')
  if (typeof comment !== 'string' || comment.length > 1000) throw new Error('Keep your comment within 1,000 characters.')
  if (photo && voice) throw new Error('Choose one attachment.')
  if (voice?.blob?.size > MAX_VOICE_SIZE_BYTES) {
    throw new Error('Voice notes must be 5 MiB or smaller. Try recording a shorter note.')
  }
  if (globalThis.navigator?.onLine === false) {
    const error = new Error('You’re offline. Reconnect and try again.')
    error.code = 'unavailable'
    throw error
  }

  const issueRef = doc(db, 'issues', id)
  let attachment = null
  if (photo || voice) {
    const validation = photo
      ? validateComplaintPhoto(photo)
      : validateComplaintAudio(voice.blob, voice.durationSeconds)
    if (!validation.valid) throw new Error(validation.error)
    assertFeedbackEligible((await getDocFromServer(issueRef)).data(), uid)
    if (auth.currentUser?.uid !== uid) throw new Error('Your sign-in changed. Try again.')
    const file = photo || voice.blob
    const kind = photo ? 'photo' : 'voice'
    const path = `resolution-feedback/${uid}/${id}/${crypto.randomUUID()}`
    const contentType = file.type || (photo ? 'image/jpeg' : 'audio/webm')
    await uploadBytes(ref(storage, path), file, { contentType })
    attachment = { kind, path }
  }

  try {
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(issueRef)
      if (auth.currentUser?.uid !== uid) throw new Error('Your sign-in changed. Try again.')
      assertFeedbackEligible(snapshot.data(), uid)
      transaction.update(issueRef, {
        feedback: {
          rating,
          tags,
          comment: sanitizeMarkdown(comment),
          attachment,
          submittedAt: serverTimestamp(),
        },
        updatedAt: serverTimestamp(),
      })
    })
  } catch (error) {
    if (attachment && auth.currentUser?.uid === uid) {
      try {
        // A failed response can follow a successful commit. Confirm against the server.
        const latest = (await getDocFromServer(issueRef)).data()
        if (latest?.reportedBy === uid && latest.feedback?.attachment?.path !== attachment.path &&
            auth.currentUser?.uid === uid) {
          await deleteObject(ref(storage, attachment.path))
        }
      } catch (cleanupError) {
        console.warn('Could not clean up the feedback attachment:', cleanupError)
      }
    }
    throw error
  }
}
