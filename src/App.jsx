import { BrowserRouter } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { AuthProvider } from '@/contexts/AuthContext'
import { SpotlightProvider } from '@/contexts/SpotlightContext'
import { AppRoutes } from '@/routes/AppRoutes'
import { Toaster } from 'react-hot-toast'
import { LanguageProvider } from '@/contexts/LanguageContext'
import KeyboardShortcutsModal from '@/components/common/KeyboardShortcutsModal'


import { useOfflineSync } from '@/hooks/useOfflineSync'
import OfflineBanner from '@/components/common/OfflineBanner'
import SyncStatusPill from '@/components/common/SyncStatusPill'
import AccessibilityBar from '@/components/common/AccessibilityBar'

function OfflineIndicators() {
  const sync = useSyncStatus()
  return (
    <>
      <OfflineBanner key={sync.userId} userId={sync.userId} queuedCount={sync.pendingCount} onSyncNow={sync.syncComplaints} />
      <SyncStatusPill {...sync} />
    </>
  )
}

function OfflineSyncController() {
  const sync = useOfflineSync()
  return (
    <>
      <OfflineBanner key={sync.userId} userId={sync.userId} queuedCount={sync.pendingCount} onSyncNow={sync.syncComplaints} />
      <SyncStatusPill {...sync} />
    </>
  )
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              <SpotlightProvider>
                <OfflineSyncController />
                <KeyboardShortcutsModal />
                <div className="app-viewport">
                  <AccessibilityBar />
                  <AppRoutes />
                </div>

                  <Toaster
                    position="top-right"
                    toastOptions={{
                      duration: 3000,
                      style: {
                        borderRadius: '12px',
                        padding: '12px 16px',
                        fontSize: '14px',
                      },
                    }}
                  />
                </SpotlightProvider>
              </OfflineSyncProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </BrowserRouter>
    </MotionConfig>
  )
}

export default App