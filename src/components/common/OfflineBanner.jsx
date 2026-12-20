import { useEffect, useState } from 'react'
import { WifiOff, Inbox, RefreshCw } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { OfflineOutboxModal } from '@/components/citizen/OfflineOutboxModal'
import { Button } from '@/components/ui/button'

export default function OfflineBanner({ userId, queuedCount = 0, onSyncNow }) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [outboxOpen, setOutboxOpen] = useState(false)
  const { t } = useLanguage()

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  if (isOnline && queuedCount === 0 && !outboxOpen) return null

  return (
    <>
      {!isOnline ? (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label={t('offlineStatus')}
          data-testid="offline-status-banner"
          className="flex flex-wrap items-center justify-center gap-3 bg-red-700 px-4 py-2.5 text-sm font-medium text-white"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('offlineMessage')}</span>
          </div>
          {queuedCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setOutboxOpen(true)}
              className="h-7 gap-1.5 text-xs bg-white/95 text-red-700 hover:bg-white"
            >
              <Inbox className="h-3.5 w-3.5" />
              Outbox ({queuedCount})
            </Button>
          )}
        </div>
      ) : queuedCount > 0 ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="outbox-pending-banner"
          className="flex flex-wrap items-center justify-center gap-3 bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/50 dark:border-amber-900/60 dark:text-amber-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <Inbox className="h-3.5 w-3.5" />
            {queuedCount} offline report{queuedCount === 1 ? '' : 's'} awaiting synchronization
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setOutboxOpen(true)}
              className="h-6 px-2 text-xs border-amber-300 dark:border-amber-800"
            >
              View Outbox
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onSyncNow({ forceAll: true })}
              className="h-6 px-2 text-xs gap-1"
            >
              <RefreshCw className="h-3 w-3" /> Sync Now
            </Button>
          </div>
        </div>
      ) : null}

      <OfflineOutboxModal
        open={outboxOpen}
        onOpenChange={setOutboxOpen}
        userId={userId}
        isOnline={isOnline}
        onSyncNow={onSyncNow}
      />
    </>
  )
}
