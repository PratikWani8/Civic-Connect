import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import toast from 'react-hot-toast'
import './index.css'
import App from './App.jsx'
import { initPWA } from '@/utils/pwaRegistration'

initPWA({
  registerSWFn: registerSW,
  isDev: import.meta.env.DEV,
  onUpdateAvailable: (updateSW) => {
    toast(
      (t) => (
        <div className="flex items-center gap-3 text-sm">
          <span>A new version is available.</span>
          <button
            type="button"
            onClick={() => {
              toast.dismiss(t.id)
              void updateSW(true)
            }}
            className="rounded-md bg-primary-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-primary-700"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => toast.dismiss(t.id)}
            aria-label="Dismiss update notification"
            className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          >
            Dismiss
          </button>
        </div>
      ),
      { id: 'pwa-update-available', duration: 15000 }
    )
  },
  onError: (error) => {
    console.error('PWA service worker registration failed:', error)
  },
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)