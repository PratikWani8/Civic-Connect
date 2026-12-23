import { useState, useEffect, useCallback } from 'react'
import { collection, query, where, onSnapshot } from 'firebase/firestore'
import { db } from '@/firebase/services'
import { isUnconfirmedEmpty } from '@/firebase/snapshot'
import { sortByCreatedAtDesc } from '@/utils/sortByCreatedAtDesc'
import {
  getReportQueryCache,
  setReportQueryCache,
} from '@/utils/reportQueryCache'

export function useCitizenComplaints(user, { useCache = false, timeoutMs = 0 } = {}) {
  const [complaints, setComplaints] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const reload = useCallback(() => {
    setReloadKey((k) => k + 1)
  }, [])

  useEffect(() => {
    if (!user) {
      setComplaints([])
      setLoading(false)
      setLoadError(false)
      return undefined
    }

    let active = true
    let receivedServerSnapshot = false
    let hasDisplayedData = false

    if (useCache) {
      setComplaints([])
    }
    setLoading(true)
    setLoadError(false)

    if (useCache) {
      getReportQueryCache(user.uid)
        .then((cachedReports) => {
          if (
            !active ||
            receivedServerSnapshot ||
            hasDisplayedData ||
            !cachedReports
          ) {
            return
          }
          hasDisplayedData = true
          setComplaints(cachedReports)
          setLoading(false)
          setLoadError(false)
        })
        .catch(() => {})
    }

    const q = query(
      collection(db, 'issues'),
      where('reportedBy', '==', user.uid)
    )

    const timeoutId = timeoutMs > 0
      ? setTimeout(() => {
          if (!active || receivedServerSnapshot) return
          setLoading(false)
          if (!hasDisplayedData) {
            setLoadError(true)
          }
        }, timeoutMs)
      : null

    const unsubscribe = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!active) return

        if (!snapshot.metadata.fromCache) {
          receivedServerSnapshot = true
          if (timeoutId) clearTimeout(timeoutId)
        }

        if (isUnconfirmedEmpty(snapshot)) {
          if (!navigator.onLine && !hasDisplayedData) {
            setLoadError(true)
            setLoading(false)
          }
          return
        }

        const list = sortByCreatedAtDesc(
          snapshot.docs.map((document) => ({
            id: document.id,
            ...document.data(),
          }))
        )

        hasDisplayedData = true
        setComplaints(list)
        setLoadError(false)
        setLoading(false)

        if (useCache && !snapshot.metadata.fromCache) {
          setReportQueryCache(user.uid, list).catch(() => {})
        }
      },
      () => {
        if (!active) return
        if (timeoutId) clearTimeout(timeoutId)
        setLoading(false)
        if (!hasDisplayedData) {
          setLoadError(true)
        }
      }
    )

    return () => {
      active = false
      if (timeoutId) clearTimeout(timeoutId)
      unsubscribe()
    }
  }, [user, reloadKey, useCache, timeoutMs])

  return {
    complaints,
    loading,
    loadError,
    reload,
    setReloadKey,
  }
}
