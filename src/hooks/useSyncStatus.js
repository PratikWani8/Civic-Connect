import { createContext, useContext } from 'react'

export const OfflineSyncContext = createContext(null)

export function useSyncStatus() {
  const sync = useContext(OfflineSyncContext)
  if (!sync) throw new Error('useSyncStatus requires OfflineSyncProvider')
  return sync
}
