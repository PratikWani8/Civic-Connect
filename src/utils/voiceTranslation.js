export const SUPPORTED_SPEECH_LANGUAGES = [
  { code: 'en-US', short: 'en', label: 'English' },
  { code: 'hi-IN', short: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'mr-IN', short: 'mr', label: 'मराठी (Marathi)' },
  { code: 'ta-IN', short: 'ta', label: 'தமிழ் (Tamil)' },
  { code: 'te-IN', short: 'te', label: 'తెలుగు (Telugu)' },
  { code: 'bn-IN', short: 'bn', label: 'বাংলা (Bengali)' },
  { code: 'es-ES', short: 'es', label: 'Español (Spanish)' },
]

export function mapUiLanguageToSpeechLocale(uiLang = 'en') {
  const match = SUPPORTED_SPEECH_LANGUAGES.find((l) => l.short === uiLang || l.code === uiLang)
  return match ? match.code : 'en-US'
}

/**
 * Formats bilingual complaint title & description from vernacular transcript and optional English summary.
 */
export function buildBilingualComplaintFields({
  transcript = '',
  englishSummary = '',
  englishTitle = '',
  speechLanguage = 'en-US',
}) {
  const cleanTranscript = String(transcript || '').trim()
  const cleanEnglish = String(englishSummary || '').trim()
  const cleanEnglishTitle = String(englishTitle || '').trim()

  if (!cleanTranscript && !cleanEnglish) {
    return { title: '', description: '' }
  }

  const isNonEnglish = !String(speechLanguage || 'en-US').toLowerCase().startsWith('en')
  const firstSentence = cleanTranscript.split(/[.!?\n।]+/).find((s) => s.trim())?.trim() || cleanTranscript

  let title = cleanEnglishTitle || firstSentence.slice(0, 80)
  if (isNonEnglish && cleanEnglishTitle && firstSentence && cleanEnglishTitle !== firstSentence) {
    title = `${firstSentence.slice(0, 45)} / ${cleanEnglishTitle.slice(0, 45)}`
  }

  let description = cleanTranscript
  if (isNonEnglish && cleanEnglish && cleanEnglish !== cleanTranscript) {
    description = `[Original (${speechLanguage})]: ${cleanTranscript}\n\n[English Summary]: ${cleanEnglish}`
  }

  return { title, description }
}

/**
 * Speaks resolution/status update aloud via Web Speech Synthesis API for accessibility.
 */
export function speakResolutionUpdate(text, lang = 'en-US', { onStart, onEnd, onError } = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onError?.(new Error('Text-to-Speech is not supported in this browser.'))
    return false
  }

  const cleanText = String(text || '').trim()
  if (!cleanText) return false

  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(cleanText)
    utterance.lang = mapUiLanguageToSpeechLocale(lang)
    utterance.rate = 0.95
    utterance.onstart = () => onStart?.()
    utterance.onend = () => onEnd?.()
    utterance.onerror = (err) => onError?.(err)
    window.speechSynthesis.speak(utterance)
    return true
  } catch (err) {
    onError?.(err)
    return false
  }
}

export function stopSpeechSynthesis() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel()
    } catch {
      // Safe ignore
    }
  }
}
