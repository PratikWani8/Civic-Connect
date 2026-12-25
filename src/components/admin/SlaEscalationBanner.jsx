
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Clock, X, ArrowRight } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { formatRemainingTime, getSlaTargetDate } from '@/utils/sla'
import { getDisplayId } from '@/firebase/complaintId'
import { useLanguage } from '@/contexts/LanguageContext'

const URGENT_THRESHOLD_MS = 2 * 60 * 60 * 1000
const DISMISS_KEY = 'civic-connect:sla-escalation-banner:dismissed'

const SEVERITY_STYLES = {
  critical: {
    container: 'border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/20',
    iconBg: 'bg-red-100 dark:bg-red-900/40',
    iconColor: 'text-red-600 dark:text-red-400',
    title: 'text-red-900 dark:text-red-200',
    subtitle: 'text-red-700 dark:text-red-300',
    dismiss: 'text-red-500 hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-900/40',
    meta: 'text-red-800 dark:text-red-200',
  },
  warning: {
    container: 'border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/20',
    iconBg: 'bg-amber-100 dark:bg-amber-900/40',
    iconColor: 'text-amber-600 dark:text-amber-400',
    title: 'text-amber-900 dark:text-amber-200',
    subtitle: 'text-amber-700 dark:text-amber-300',
    dismiss: 'text-amber-500 hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-amber-900/40',
    meta: 'text-amber-800 dark:text-amber-200',
  },
}

function isActiveComplaint(complaint) {
  return (
    complaint &&
    complaint.status !== 'Resolved' &&
    complaint.status !== 'Rejected'
  )
}

function getUrgentComplaints(complaints, now) {
  return complaints
    .filter(isActiveComplaint)
    .map((complaint) => {
      const targetDate = getSlaTargetDate(
        complaint.createdAt,
        complaint.category,
        complaint.department
      )

      if (!targetDate) {
        return null
      }

      const remainingMs = targetDate.getTime() - now

      if (remainingMs > URGENT_THRESHOLD_MS) {
        return null
      }

      return {
        complaint,
        targetDate,
        remainingMs,
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.remainingMs - b.remainingMs)
}

function wasDismissedThisSession() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === 'true'
  } catch {
    return false
  }
}

export function SlaEscalationBanner({
  complaints = [],
  onShowUrgentTickets,
}) {
  const { t } = useLanguage()

  const [now, setNow] = useState(() => Date.now())
  const [dismissed, setDismissed] = useState(wasDismissedThisSession)

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => clearInterval(interval)
  }, [])

  const urgentComplaints = useMemo(
    () => getUrgentComplaints(complaints, now),
    [complaints, now]
  )

  const mostUrgent = urgentComplaints[0]

  const handleDismiss = () => {
    setDismissed(true)

    try {
      sessionStorage.setItem(DISMISS_KEY, 'true')
    } catch {
      // Ignore storage errors; dismissal still works for this render.
    }
  }

  if (dismissed || urgentComplaints.length === 0) {
    return null
  }

  const isBreached = mostUrgent.remainingMs <= 0
  const severityStyles = isBreached ? SEVERITY_STYLES.critical : SEVERITY_STYLES.warning
  const ticketId = getDisplayId(mostUrgent.complaint)
  const timeText = formatRemainingTime(mostUrgent.remainingMs)

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={{ duration: 0.25 }}
        className={`mb-6 rounded-xl border p-4 shadow-sm ${severityStyles.container}`}
        role={isBreached ? 'alert' : 'status'}
        aria-live={isBreached ? 'assertive' : 'polite'}
        aria-label={t('urgentSlaEscalation')}
      >
        <div className="flex items-start gap-3">
          <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${severityStyles.iconBg}`}>
            <AlertTriangle
              className={`h-5 w-5 ${severityStyles.iconColor}`}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className={`text-sm font-bold ${severityStyles.title}`}>
                  {isBreached
                    ? t('urgentSlaEscalation')
                    : t('prioritySlaEscalation')}
                </p>

                <p className={`mt-1 text-sm ${severityStyles.subtitle}`}>
                  {t('urgentTicketsRequireAttention')
                    .replace('{count}', String(urgentComplaints.length))}
                </p>
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                className={`rounded-md p-1.5 transition ${severityStyles.dismiss}`}
                aria-label={t('dismissSlaBanner')}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <div className={`flex items-center gap-1.5 ${severityStyles.meta}`}>
                <span className="font-medium">{t('mostUrgent')}:</span>
                <span className="font-mono font-bold">{ticketId}</span>
              </div>

              <div className={`flex items-center gap-1.5 font-mono font-bold ${severityStyles.meta}`}>
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />

                {isBreached ? (
                  <span>
                    {t('slaOverdueBy').replace('{time}', timeText)}
                  </span>
                ) : (
                  <span>
                    {t('slaTimeRemaining').replace('{time}', timeText)}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onShowUrgentTickets}
              className="mt-4 inline-flex items-center gap-2 rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 dark:focus:ring-offset-red-950"
            >
              {t('showUrgentTickets')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  )
}

export { URGENT_THRESHOLD_MS, getUrgentComplaints }
