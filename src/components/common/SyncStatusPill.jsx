import { AlertTriangle, RefreshCw, WifiOff, CloudUpload } from 'lucide-react'
import { useOfflineSync } from '@/hooks/useOfflineSync'

export default function SyncStatusPill() {
  const { syncComplaints, pendingCount, isOnline, isSyncing, hasFailed } = useOfflineSync()

  if (pendingCount === 0) return null

  const statusText = !isOnline
    ? `${pendingCount} ${pendingCount === 1 ? 'complaint' : 'complaints'} waiting for connection`
    : hasFailed
      ? `${pendingCount} ${pendingCount === 1 ? 'complaint' : 'complaints'} not synced`
      : isSyncing
        ? `Syncing ${pendingCount} ${pendingCount === 1 ? 'complaint' : 'complaints'} to municipal server...`
        : `${pendingCount} ${pendingCount === 1 ? 'complaint' : 'complaints'} pending sync`

  return (
    <div
      role={hasFailed ? 'alert' : 'status'}
      aria-live="polite"
      className="fixed left-1/2 top-4 z-[100] flex w-[calc(100%-2rem)] max-w-fit -translate-x-1/2 items-center gap-3 rounded-full border border-slate-200 bg-white/95 px-4 py-2.5 text-sm text-slate-800 shadow-lg shadow-slate-900/10 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
    >
      <span className={`relative flex h-2.5 w-2.5 shrink-0 ${isSyncing ? 'animate-pulse' : ''}`}>
        <span className={`absolute inline-flex h-full w-full rounded-full opacity-60 ${isSyncing ? 'animate-ping' : ''} ${hasFailed ? 'bg-amber-500' : isOnline ? 'bg-sky-500' : 'bg-slate-400'}`} />
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${hasFailed ? 'bg-amber-500' : isOnline ? 'bg-sky-500' : 'bg-slate-400'}`} />
      </span>

      {hasFailed ? (
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
      ) : isOnline ? (
        <CloudUpload className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
      ) : (
        <WifiOff className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
      )}

      <span className="min-w-0 truncate">{statusText}</span>

      {isOnline && (
        <button
          type="button"
          onClick={syncComplaints}
          disabled={isSyncing}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          {isSyncing ? 'Retrying...' : 'Retry Now'}
        </button>
      )}
    </div>
  )
}
