import { useOfflineSync } from '@/hooks/useOfflineSync'
import { OfflineSyncContext } from '@/hooks/useSyncStatus'

export function OfflineSyncProvider({ children }) {
  const sync = useOfflineSync()
  return <OfflineSyncContext.Provider value={sync}>{children}</OfflineSyncContext.Provider>
}
