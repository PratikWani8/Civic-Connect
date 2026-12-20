import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { defineSecret } from 'firebase-functions/params'

const googleTranslateApiKey = defineSecret('GOOGLE_TRANSLATE_API_KEY')

const supportedLanguages = new Set([
  'en', 'hi', 'mr', 'ta', 'te', 'bn', 'es',
])

export const translateComplaint = onCall(
  {
    region: process.env.FUNCTIONS_REGION || 'us-central1',
    secrets: [googleTranslateApiKey],
    enforceAppCheck: true,
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in to translate complaints.')
    }

    const { title, description, sourceLanguage = 'auto', targetLanguage = 'en' } =
      request.data || {}

    if (
      typeof title !== 'string' ||
      typeof description !== 'string' ||
      !title.trim() ||
      !description.trim()
    ) {
      throw new HttpsError('invalid-argument', 'A title and description are required.')
    }

    if (!supportedLanguages.has(targetLanguage)) {
      throw new HttpsError('invalid-argument', 'Unsupported target language.')
    }

    if (sourceLanguage !== 'auto' && !supportedLanguages.has(sourceLanguage)) {
      throw new HttpsError('invalid-argument', 'Unsupported source language.')
    }

    let apiKey
    try {
      apiKey = googleTranslateApiKey.value()
    } catch {
      return { status: 'unavailable', reason: 'translation_not_configured' }
    }

    if (!apiKey) {
      return { status: 'unavailable', reason: 'translation_not_configured' }
    }

    try {
      const body: { q: string[]; target: string; format: string; source?: string } = {
        q: [title, description],
        target: targetLanguage,
        format: 'text',
      }

      if (sourceLanguage !== 'auto') body.source = sourceLanguage

      const response = await fetch(
        `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      )

      if (!response.ok) {
        console.error('Google Translate request failed:', response.status)
        return { status: 'failed', reason: 'translation_provider_error' }
      }

      const result = await response.json()
      const translations = result?.data?.translations

      if (!Array.isArray(translations) || translations.length !== 2) {
        return { status: 'failed', reason: 'invalid_translation_response' }
      }

      return {
        status: 'translated',
        translatedTitle: translations[0].translatedText,
        translatedDescription: translations[1].translatedText,
        detectedLanguage: translations[0].detectedSourceLanguage || sourceLanguage,
        translatedLanguage: targetLanguage,
        provider: 'google-translate',
      }
    } catch (error) {
      console.error('Complaint translation failed:', error)
      return { status: 'failed', reason: 'translation_request_failed' }
    }
  }
)
