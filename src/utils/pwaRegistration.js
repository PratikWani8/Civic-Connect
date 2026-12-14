const LEGACY_MESSAGING_SW_PATH = '/firebase-messaging-sw.js'
const PWA_SW_PATH = '/sw.js'
const LEGACY_CACHE_PREFIXES = ['civic-connect-app-', 'civic-connect-runtime-']

function getRegistrationScripts(registration) {
  return [
    registration?.installing?.scriptURL,
    registration?.waiting?.scriptURL,
    registration?.active?.scriptURL,
  ].filter(Boolean)
}

function isRootScope(scopeUrl) {
  try {
    return new URL(scopeUrl).pathname === '/'
  } catch {
    return false
  }
}

/**
 * Unregisters stale root-scoped service workers from earlier deployments/dev runs
 * when running in dev mode (where VitePWA does not serve /sw.js) and clears
 * legacy manual caches so Vite's dev server and HMR modules remain clean.
 */
export async function cleanupLegacyRootServiceWorkers({
  serviceWorker = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
  cachesApi = typeof caches !== 'undefined' ? caches : undefined,
  includePwaSw = false,
} = {}) {
  if (serviceWorker && typeof serviceWorker.getRegistrations === 'function') {
    try {
      const registrations = await serviceWorker.getRegistrations()
      await Promise.all(
        registrations
          .filter((registration) => {
            if (!isRootScope(registration.scope)) return false
            const scripts = getRegistrationScripts(registration)
            if (scripts.length === 0) return false
            const hasPwaSw = scripts.some((url) => url.includes(PWA_SW_PATH))
            if (includePwaSw && hasPwaSw) return true
            // Preserve a root registration that is already running or upgrading to /sw.js.
            if (!includePwaSw && hasPwaSw) return false
            return scripts.some((url) => url.includes(LEGACY_MESSAGING_SW_PATH))
          })
          .map((registration) => registration.unregister())
      )
    } catch {
      // Ignore cleanup errors when storage or service workers are restricted.
    }
  }

  if (cachesApi && typeof cachesApi.keys === 'function' && typeof cachesApi.delete === 'function') {
    try {
      const keys = await cachesApi.keys()
      await Promise.all(
        keys
          .filter((key) => LEGACY_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)))
          .map((key) => cachesApi.delete(key))
      )
    } catch {
      // Ignore cache cleanup failures.
    }
  }
}

/**
 * Initializes the single root-scoped PWA service worker via vite-plugin-pwa.
 * Uses prompt-based updates (never forcing an automatic reload mid-session) and
 * skips SW registration in Vite dev mode while cleaning up any legacy root SWs.
 */
export function initPWA({
  registerSWFn,
  isDev = false,
  serviceWorker = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
  cachesApi = typeof caches !== 'undefined' ? caches : undefined,
  onUpdateAvailable,
  onOfflineReady,
  onError,
} = {}) {
  if (isDev) {
    void cleanupLegacyRootServiceWorkers({
      serviceWorker,
      cachesApi,
      includePwaSw: true,
    })
    return async () => {}
  }

  if (!serviceWorker || typeof registerSWFn !== 'function') {
    return async () => {}
  }

  let updateSW = async () => {}
  const triggerUpdate = (reloadPage = true) => updateSW(reloadPage)
  updateSW = registerSWFn({
    immediate: true,
    onNeedRefresh() {
      onUpdateAvailable?.(triggerUpdate)
    },
    onOfflineReady() {
      onOfflineReady?.()
    },
    onRegisterError(error) {
      onError?.(error)
    },
  })

  return triggerUpdate
}
