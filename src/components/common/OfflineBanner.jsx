
import { useEffect, useState, useCallback } from 'react'
import { WifiOff, Inbox, RefreshCw } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { auth } from '@/firebase/services'
import {
  getQueuedSubmissions,
  subscribeOfflineQueueChanges,
} from '@/utils/offlineSyncQueue'
import { OfflineOutboxModal } from '@/components/citizen/OfflineOutboxModal'
import { Button } from '@/components/ui/button'
import { getSavedComplaintDrafts } from '@/utils/idbOfflineDrafts'

export default function OfflineBanner({ userId = null }) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [queuedCount, setQueuedCount] = useState(0)
  const [draftCount, setDraftCount] = useState(0)
  const [outboxOpen, setOutboxOpen] = useState(false)
  const { t } = useLanguage()

  const activeUid = userId ?? auth?.currentUser?.uid ?? null

  const refreshQueueCount = useCallback(async () => {
    try {
      const [items, drafts] = await Promise.all([getQueuedSubmissions(activeUid), getSavedComplaintDrafts(activeUid)])
      setQueuedCount(items.length)
      setDraftCount(drafts.length)
    } catch {
      setQueuedCount(0)
      setDraftCount(0)
    }
  }, [activeUid])

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    refreshQueueCount()
    const unsubscribeQueue = subscribeOfflineQueueChanges(refreshQueueCount)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      unsubscribeQueue()
    }
  }, [refreshQueueCount])

  const triggerManualSync = async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      window.dispatchEvent(new Event('online'))
    }
  }

  if (isOnline && queuedCount === 0 && draftCount === 0 && !outboxOpen) return null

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
          {(queuedCount > 0 || draftCount > 0) && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setOutboxOpen(true)}
              className="h-7 gap-1.5 text-xs bg-white/95 text-red-700 hover:bg-white"
            >
              <Inbox className="h-3.5 w-3.5" />
              Outbox ({queuedCount + draftCount})
            </Button>
          )}
        </div>
      ) : queuedCount > 0 || draftCount > 0 ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="outbox-pending-banner"
          className="flex flex-wrap items-center justify-center gap-3 bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/50 dark:border-amber-900/60 dark:text-amber-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <Inbox className="h-3.5 w-3.5" />
            {queuedCount > 0 ? queuedCount + ' offline report' + (queuedCount === 1 ? '' : 's') + ' awaiting synchronization' : draftCount + ' saved complaint draft' + (draftCount === 1 ? '' : 's') + ' on this device'}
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
              onClick={triggerManualSync}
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
        userId={activeUid}
        isOnline={isOnline}
        onSyncNow={triggerManualSync}
      />
    </>
  )
}
