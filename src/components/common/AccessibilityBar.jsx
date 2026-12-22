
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
        aria-expanded={open}
        aria-controls="accessibility-controls"
        onClick={() => open ? closePanel() : setOpen(true)}
        className="flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 md:hidden dark:border-slate-600 dark:bg-slate-900 dark:focus-visible:outline-sky-300"
      >
        {open ? <X size={18} aria-hidden="true" /> : <Accessibility size={18} aria-hidden="true" />}
        {t('accessibilitySettings')}
      </button>
      <div
        id="accessibility-controls"
        className={cn(
          'max-h-[45dvh] w-full flex-col gap-1 overflow-y-auto bg-white md:max-h-[80dvh] md:w-auto md:flex md:rounded-2xl md:border md:border-slate-300 md:p-1.5 md:shadow-lg dark:border-slate-600 dark:bg-slate-900',
          open ? 'flex' : 'hidden'
        )}
      >
        {[
          ['decreaseTextSize', 'A−', decreaseFont, fontSize === FONT_SIZES[0]],
          ['resetTextSize', 'A', () => setFontSize(DEFAULT_SIZE), false],
          ['increaseTextSize', 'A+', increaseFont, fontSize === FONT_SIZES.at(-1)],
        ].map(([label, text, onClick, disabled]) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={t(label)}
            title={t(label)}
            className={controlClass}
          >
            <span className="w-6">{text}</span>
            <span className="text-sm md:hidden">{t(label)}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setHighContrast((current) => !current)}
          aria-label={t('toggleHighContrast')}
          title={t('toggleHighContrast')}
          aria-pressed={highContrast}
          className={cn(controlClass, 'border-t border-slate-300 aria-pressed:ring-2 aria-pressed:ring-inset')}
        >
          <Contrast aria-hidden="true" size={21} />
          <span className="text-sm md:hidden">{t('toggleHighContrast')}</span>
        </button>
      </div>
    </div>
  )
}
