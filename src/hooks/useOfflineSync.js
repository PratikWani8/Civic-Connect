import { useEffect, useCallback, useRef, useState } from 'react'
import { auth } from '@/firebase/services'
import { syncOfflineComplaint } from '@/firebase/offlineComplaintSync'
import { useAuth } from '@/hooks/useAuth'
import { withOfflineSyncLock } from '@/utils/syncLock'
import { migrateOfflineSubmissions } from '@/utils/offlineMigration'
import {
  SYNC_STATES, STALE_SYNC_TIMEOUT_MS, subscribeOfflineQueueChanges,
  SYNC_STATES,
  QUEUE_CHANGE_EVENT,
  calculateBackoffMs,
  getPendingSubmissionsForSync,
  getQueuedSubmissions,
  registerBackgroundSync,
  removeSyncedSubmission,
  updateSubmissionState,
} from '@/utils/offlineSyncQueue'

export function useOfflineSync() {
  const { user } = useAuth()
  const isMountedRef = useRef(true)
  const syncingRef = useRef(null)
  const retryTimerRef = useRef(null)
  const [pendingCount, setPendingCount] = useState(0)
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine
  )
  const [isSyncing, setIsSyncing] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  const refreshQueue = useCallback(async () => {
    if (!isMountedRef.current) return
    if (!user?.uid) {
      setPendingCount(0)
      return
    }

    try {
      const items = await getQueuedSubmissions(user.uid)
      const uniqueIds = new Set(
        (Array.isArray(items) ? items : [])
          .filter((item) => item && !item.isDraft && item.recordType !== 'draft')
          .map((item) => item.localId)
          .filter(Boolean)
      )
      if (isMountedRef.current && auth.currentUser?.uid === user.uid) {
        setPendingCount(items.length)
      const [primaryItems, legacyCount] = await Promise.all([
        getQueuedSubmissions(user.uid),
        offlineQueue.getOfflineComplaintCount(user.uid),
      ])

      if (isMountedRef.current) {
        setPendingCount(primaryItems.length + legacyCount)
      }
    } catch (error) {
      if (isMountedRef.current && auth.currentUser?.uid === user.uid) {
        setHasFailed(true)
      }
      console.error('Unable to read offline complaint queue:', error)
    }
  }, [user?.uid])

  const syncComplaints = useCallback(async ({ forceAll = false, localId } = {}) => {
    let session = null
    let didAcquireSync = false

    try {
      session = auth.currentUser
      if (
        typeof navigator === 'undefined' ||
        !session ||
        session.uid !== user?.uid
      ) {
        clearRetryTimer()
        return
      }

      if (!isMountedRef.current || syncingRef.current === session) {
        return
      }

      clearRetryTimer()
      syncingRef.current = session
      didAcquireSync = true
      setIsSyncing(true)
      setHasFailed(false)
      const current = () => isMountedRef.current && auth.currentUser === session
      const schedule = delay => {
        if (!current() || !navigator.onLine) return
        clearRetryTimer()
        retryTimerRef.current = setTimeout(() => syncComplaints(), Math.max(1000, delay))
      }
      const acquired = await withOfflineSyncLock(async () => {
        const errors = await migrateOfflineSubmissions(session.uid)
        if (!current()) return
        if (errors.length) {
          setHasFailed(true)
          console.error('Offline migration incomplete:', errors)
        }
        if (!navigator.onLine) return
        const pendingItems = forceAll
          ? (await getQueuedSubmissions(session.uid)).filter(item =>
              [SYNC_STATES.QUEUED, SYNC_STATES.FAILED].includes(item.syncState))
          : await getPendingSubmissionsForSync(session.uid)

        for (const complaint of pendingItems) {
          if (localId && complaint.localId !== localId) continue
          if (!isMountedRef.current || !navigator.onLine || auth.currentUser !== session) break

          try {
            const claimed = await updateSubmissionState(complaint.localId, SYNC_STATES.SYNCING, { claim: true })
            if (!claimed || !current()) continue
            await syncOfflineComplaint(complaint, session, {
              recordAttempt: attemptId => updateSubmissionState(
                complaint.localId, SYNC_STATES.SYNCING, { evidenceAttemptId: attemptId }
              ),
            })
            await removeSyncedSubmission(complaint.localId)
          } catch (error) {
            if (current()) setHasFailed(true)
            if (error.code === 'VERSION_CONFLICT') {
              await updateSubmissionState(complaint.localId, SYNC_STATES.CONFLICT, {
                lastError: error.message, nextRetryAt: 0,
              })
              continue
            }
            const nextRetryCount = (Number(complaint.retryCount) || 0) + 1
            const backoffMs = Math.max(calculateBackoffMs(nextRetryCount - 1), (error.retryAfterSeconds || 0) * 1000)
            try {
              await updateSubmissionState(complaint.localId, SYNC_STATES.FAILED, {
                retryCount: nextRetryCount,
                nextRetryAt: Date.now() + backoffMs,
                lastError: error?.message || 'Sync failed',
              })
              registerBackgroundSync()
            } catch (stateError) {
              console.error('Unable to update primary offline queue state:', stateError)
            }
            console.error('Failed to synchronize offline submission:', complaint.localId, error)
          }
        }

        const remaining = await getQueuedSubmissions(session.uid)
        const delays = errors.length ? [30000] : []
        for (const item of remaining) {
          if (item.syncState === SYNC_STATES.FAILED) delays.push(item.nextRetryAt - Date.now())
          if (item.syncState === SYNC_STATES.QUEUED) delays.push(1000)
          if (item.syncState === SYNC_STATES.SYNCING) {
            delays.push((Date.parse(item.syncAttemptAt) || 0) + STALE_SYNC_TIMEOUT_MS - Date.now())
          }
        }
        if (delays.length) schedule(Math.min(...delays))
      })
      if (acquired === false) schedule(2000)
    } catch (error) {
      clearRetryTimer()
      if (isMountedRef.current) {
        setHasFailed(true)
      }
      console.error('Offline synchronization failed:', error)
    } finally {
      if (didAcquireSync) {
        if (syncingRef.current === session) syncingRef.current = null
        if (isMountedRef.current && auth.currentUser === session) {
          setIsSyncing(false)
          await refreshQueue()
        }
      }
    }
  }, [user?.uid, refreshQueue, clearRetryTimer])

  useEffect(() => {
    isMountedRef.current = true
    setPendingCount(0)
    setIsSyncing(false)
    setHasFailed(false)

    const runSafely = (action, label) => {
      Promise.resolve(action()).catch((error) => {
        console.error(`${label}:`, error)
      })
    }

    const handleOnline = () => {
      setIsOnline(true)
      runSafely(syncComplaints, 'Online offline synchronization failed')
    }
    const handleOffline = () => {
      setIsOnline(false)
      clearRetryTimer()
    }
    const handleQueueChange = () => {
      runSafely(refreshQueue, 'Offline queue refresh failed')
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    const unsubscribe = subscribeOfflineQueueChanges(handleQueueChange)
    const handleMessage = event => {
      if (event.data?.type === 'CIVIC_OFFLINE_SYNC') syncComplaints()
    }
    navigator.serviceWorker?.addEventListener('message', handleMessage)
    window.addEventListener(QUEUE_CHANGE_EVENT, handleQueueChange)
    window.addEventListener('offline-queue-updated', handleQueueChange)
    runSafely(refreshQueue, 'Initial offline queue refresh failed')
    runSafely(syncComplaints, 'Initial offline synchronization failed')

    return () => {
      isMountedRef.current = false
      clearRetryTimer()
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      unsubscribe()
      navigator.serviceWorker?.removeEventListener('message', handleMessage)
    }
  }, [refreshQueue, syncComplaints, clearRetryTimer])

  return { userId: user?.uid, syncComplaints, pendingCount, isOnline, isSyncing, hasFailed }
}
      window.removeEventListener(QUEUE_CHANGE_EVENT, handleQueueChange)
      window.removeEventListener('offline-queue-updated', handleQueueChange)
    }
  }, [refreshQueue, syncComplaints, clearRetryTimer])

  return { syncComplaints, pendingCount, isOnline, isSyncing, hasFailed }
}
