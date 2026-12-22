/**
 * Cloud Function Trigger & Pipeline for Multilingual Voice-to-Text & Vernacular Audio Translation
 * Uses Gemini 1.5 Flash Audio API for non-browser-supported languages and bilingual summarization.
 */

import { onDocumentWritten } from 'firebase-functions/v2/firestore'
import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

/**
 * Transcribes and translates an uploaded voice memo using Gemini 1.5 Flash Audio API,
 * with graceful fallback to existing client-captured transcript.
 */
export async function transcribeAndTranslateVoiceNote(
  { audioUrl, mimeType = 'audio/webm', speechLanguage = 'en-US', existingTranscript = '' },
  options = {}
) {
  const apiKey = options.geminiApiKey || process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY
  const fetchFn = options.fetchFn || (typeof fetch === 'function' ? fetch : null)

  if (apiKey && fetchFn && audioUrl) {
    try {
      const prompt = `You are a civic grievance transcription and translation assistant.
Listen to the attached citizen voice memo (hint language: ${speechLanguage || 'auto-detect'}).
Return strict JSON with:
- detectedLanguage: BCP-47 language tag or language name
- originalTranscript: accurate verbatim transcript in the original spoken language
- englishTitle: concise English title (max 10 words)
- englishTranslation: full English translation of the grievance
- englishSummary: 1-2 sentence English summary for municipal officers`

      const parts = [{ text: prompt }]

      if (options.inlineAudioBase64) {
        parts.push({
          inlineData: {
            mimeType,
            data: options.inlineAudioBase64,
          },
        })
      } else {
        parts.push({
          text: `Audio URL: ${audioUrl}\nClient Transcript Hint: ${existingTranscript || 'N/A'}`,
        })
      }

      const response = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
          }),
        }
      )

      if (response.ok) {
        const data = await response.json()
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text
        if (rawText) {
          const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim()
          const parsed = JSON.parse(cleaned)
          return {
            detectedLanguage: parsed.detectedLanguage || speechLanguage || 'unknown',
            originalTranscript: parsed.originalTranscript || existingTranscript || '',
            englishTitle: parsed.englishTitle || '',
            englishTranslation: parsed.englishTranslation || parsed.englishSummary || '',
            englishSummary: parsed.englishSummary || parsed.englishTranslation || '',
            source: 'gemini-1.5-flash',
          }
        }
      }
    } catch (err) {
      console.warn('[VoiceTranscription] Gemini audio call failed, using fallback:', err?.message || err)
    }
  }

  const fallbackTranscript = String(existingTranscript || '').trim()
  return {
    detectedLanguage: speechLanguage || 'en-US',
    originalTranscript: fallbackTranscript,
    englishTitle: fallbackTranscript ? fallbackTranscript.slice(0, 60) : '',
    englishTranslation: fallbackTranscript
      ? (String(speechLanguage).startsWith('en')
          ? fallbackTranscript
          : `[Auto-queued for officer review] ${fallbackTranscript}`)
      : '',
    englishSummary: fallbackTranscript,
    source: 'fallback',
  }
}

/**
 * Pure handler for `onVoiceReportUpload` Firestore trigger.
 */
export async function handleVoiceReportUpload(change, context = {}, options = {}) {
  const afterSnap = change?.after || change
  if (!afterSnap || (typeof afterSnap.exists === 'function' && !afterSnap.exists())) {
    return { skipped: true, reason: 'Document deleted or missing' }
  }

  const data = typeof afterSnap.data === 'function' ? afterSnap.data() || {} : afterSnap || {}
  const audioNote = data.audioNote
  if (!audioNote?.url) {
    return { skipped: true, reason: 'No audioNote present' }
  }

  if (data.audioTranscription?.processedAt && !options.force) {
    return { skipped: true, reason: 'Already transcribed' }
  }

  const issueId = context?.params?.issueId || afterSnap.id
  const result = await transcribeAndTranslateVoiceNote(
    {
      audioUrl: audioNote.url,
      mimeType: audioNote.contentType || 'audio/webm',
      speechLanguage: audioNote.speechLanguage || 'en-US',
      existingTranscript: audioNote.transcript || '',
    },
    options
  )

  const transcriptionRecord = {
    ...result,
    processedAt: new Date().toISOString(),
  }

  const updates = {
    audioTranscription: transcriptionRecord,
  }

  if (result.englishSummary && data.description && !data.description.includes(result.englishSummary)) {
    updates.bilingualDescription = `${data.description}\n\n[English Translation]: ${result.englishSummary}`
  }

  if (issueId && !options.skipWrite) {
    const firestore =
      options.firestore ||
      (() => {
        const app = getApps().find(({ name }) => name === '[DEFAULT]') ?? initializeApp()
        return getFirestore(app)
      })()
    await firestore.doc(`issues/${issueId}`).update(updates)
  }

  return {
    success: true,
    issueId,
    transcription: transcriptionRecord,
  }
}

export const onVoiceReportUpload = onDocumentWritten('issues/{issueId}', async (event) => {
  return handleVoiceReportUpload(event.data, { params: event.params })
})
