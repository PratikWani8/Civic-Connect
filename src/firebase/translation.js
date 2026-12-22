import { getFunctions, httpsCallable } from 'firebase/functions'
import { app } from './appInstance'

const functions = getFunctions(app, 'us-central1')
const translateCallable = httpsCallable(functions, 'translateComplaint')

export async function translateComplaint({
  title,
  description,
  sourceLanguage = 'auto',
  targetLanguage = 'en',
}) {
  try {
    const result = await translateCallable({
      title,
      description,
      sourceLanguage,
      targetLanguage,
    })

    return result.data
  } catch (error) {
    console.error('Complaint translation unavailable:', error)
    return {
      status: 'failed',
      reason: error?.code || 'translation_request_failed',
    }
  }
}
