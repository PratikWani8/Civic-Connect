
import { useEffect, useRef, useState } from 'react'
import { Accessibility, Contrast, X } from 'lucide-react'
import { cn } from '@/utils/cn'
import { useLanguage } from '@/contexts/LanguageContext'

const FONT_SIZES = [14, 16, 18, 20, 22]
const DEFAULT_SIZE = 16

function getSavedFontSize() {
  try {
    const saved = Number(localStorage.getItem('civic-font-size'))
    return FONT_SIZES.includes(saved) ? saved : DEFAULT_SIZE
  } catch {
    return DEFAULT_SIZE
  }
}

function getSavedContrast() {
  try {
    return localStorage.getItem('civic-high-contrast') === 'true'
  } catch {
    return false
  }
}

export default function AccessibilityBar() {
  const { t } = useLanguage()

  const trigger = useRef(null)
  const [open, setOpen] = useState(false)

  function closePanel() {
    setOpen(false)
    trigger.current.focus({ preventScroll: true })
  }

  const [fontSize, setFontSize] = useState(getSavedFontSize)
  const [highContrast, setHighContrast] = useState(getSavedContrast)

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--accessibility-font-size',
      `${fontSize}px`
    )

    try {
      localStorage.setItem('civic-font-size', String(fontSize))
    } catch {
      // Storage may be unavailable
    }
  }, [fontSize])

  useEffect(() => {
    document.documentElement.classList.toggle(
      'high-contrast',
      highContrast
    )

    try {
      localStorage.setItem(
        'civic-high-contrast',
        String(highContrast)
      )
    } catch {
      // Storage may be unavailable
    }
  }, [highContrast])

  const decreaseFont = () => {
    setFontSize((current) =>
      FONT_SIZES[Math.max(0, FONT_SIZES.indexOf(current) - 1)]
    )
  }

  const increaseFont = () => {
    setFontSize((current) =>
      FONT_SIZES[
        Math.min(FONT_SIZES.length - 1, FONT_SIZES.indexOf(current) + 1)
      ]
    )
  }

  const controlClass = 'flex min-h-11 shrink-0 items-center gap-3 px-3 md:size-11 md:justify-center md:px-0 rounded-lg font-semibold hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 disabled:opacity-50 dark:hover:bg-slate-700 dark:focus-visible:outline-sky-300'

  return (
    <div
      role="group"
      aria-label={t('accessibilitySettings')}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation()
          closePanel()
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      className="accessibility-dock fixed bottom-0 right-0 z-40 flex flex-col-reverse items-end text-slate-900 max-md:max-w-full max-md:border-t max-md:rounded-t-xl max-md:border-slate-300 max-md:bg-white max-md:px-3 max-md:py-3 md:right-2 md:bottom-1/2 md:translate-y-1/2 dark:text-white dark:max-md:bg-slate-900 print:hidden"
    >
      <button
        ref={trigger}
        type="button"
        onClick={decreaseFont}
        disabled={fontSize === FONT_SIZES[0]}
        aria-label={t('decreaseTextSize')}
        className="rounded-md border px-3 py-2 text-gray-900 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50 dark:text-white dark:hover:bg-gray-800"
      >
        A−
      </button>

      <button
        type="button"
        onClick={() => setFontSize(DEFAULT_SIZE)}
        aria-label={t('resetTextSize')}
        className="rounded-md border px-3 py-2 text-gray-900 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-white dark:hover:bg-gray-800"
      >
        {open ? <X size={18} aria-hidden="true" /> : <Accessibility size={18} aria-hidden="true" />}
        {t('accessibilitySettings')}
      </button>

      <button
        type="button"
        onClick={increaseFont}
        disabled={fontSize === FONT_SIZES[FONT_SIZES.length - 1]}
        aria-label={t('increaseTextSize')}
        className="rounded-md border px-3 py-2 text-gray-900 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50 dark:text-white dark:hover:bg-gray-800"
      >
        A+
      </button>

      <button
        type="button"
        onClick={() => setHighContrast((current) => !current)}
        aria-label={t('toggleHighContrast')}
        aria-pressed={highContrast}
        className="rounded-md border px-3 py-2 text-gray-900 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-white dark:hover:bg-gray-800"
      >
        {t('highContrast')} {highContrast ? t('on') : t('off')}
      </button>
    </div>
  )
}
