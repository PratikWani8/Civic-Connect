import { useEffect } from 'react'
import { render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useSyncStatus } from '@/hooks/useSyncStatus'
import { OfflineSyncProvider } from './OfflineSyncContext'

const start = vi.fn()
const stop = vi.fn()
const syncComplaints = vi.fn()

vi.mock('@/hooks/useOfflineSync', () => ({
  useOfflineSync() {
    useEffect(() => {
      start()
      return stop
    }, [])
    return { syncComplaints }
  },
}))

function Consumer() {
  expect(useSyncStatus().syncComplaints).toBe(syncComplaints)
  return null
}

it('keeps a single sync lifecycle with zero, one or multiple consumers', () => {
  const view = render(<OfflineSyncProvider />)
  expect(start).toHaveBeenCalledOnce()
  view.rerender(<OfflineSyncProvider><Consumer /><Consumer /></OfflineSyncProvider>)
  view.rerender(<OfflineSyncProvider><Consumer /></OfflineSyncProvider>)
  view.rerender(<OfflineSyncProvider />)
  expect(start).toHaveBeenCalledOnce()
  expect(stop).not.toHaveBeenCalled()
  view.unmount()
  expect(stop).toHaveBeenCalledOnce()
})
