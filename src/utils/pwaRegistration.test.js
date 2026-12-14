import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  cleanupLegacyRootServiceWorkers,
  initPWA,
} from './pwaRegistration'

describe('PWA service worker registration (Issue #398)', () => {
  it('registers only the PWA service worker in production and invokes onUpdateAvailable without reloading', () => {
    const updateSwMock = vi.fn().mockResolvedValue(undefined)
    let capturedCallbacks = null
    const registerSWMock = vi.fn((callbacks) => {
      capturedCallbacks = callbacks
      return updateSwMock
    })
    const onUpdateAvailable = vi.fn()
    const onOfflineReady = vi.fn()
    const onError = vi.fn()

    const serviceWorker = {
      register: vi.fn(),
      getRegistrations: vi.fn().mockResolvedValue([]),
    }

    initPWA({
      registerSWFn: registerSWMock,
      isDev: false,
      serviceWorker,
      onUpdateAvailable,
      onOfflineReady,
      onError,
    })

    expect(registerSWMock).toHaveBeenCalledTimes(1)
    expect(serviceWorker.register).not.toHaveBeenCalled()

    capturedCallbacks.onOfflineReady()
    expect(onOfflineReady).toHaveBeenCalledTimes(1)

    capturedCallbacks.onNeedRefresh()
    expect(onUpdateAvailable).toHaveBeenCalledTimes(1)
    expect(updateSwMock).not.toHaveBeenCalled()

    // Explicit user refresh triggers updateSW(true)
    const triggerUpdate = onUpdateAvailable.mock.calls[0][0]
    triggerUpdate()
    expect(updateSwMock).toHaveBeenCalledWith(true)

    const swError = new Error('SW failure')
    capturedCallbacks.onRegisterError(swError)
    expect(onError).toHaveBeenCalledWith(swError)
  })

  it('skips SW registration in dev mode and cleans legacy root messaging worker while preserving scoped FCM worker', async () => {
    const rootMessagingUnregister = vi.fn().mockResolvedValue(true)
    const scopedMessagingUnregister = vi.fn().mockResolvedValue(true)

    const serviceWorker = {
      getRegistrations: vi.fn().mockResolvedValue([
        {
          scope: 'http://localhost:5173/',
          active: { scriptURL: 'http://localhost:5173/firebase-messaging-sw.js' },
          unregister: rootMessagingUnregister,
        },
        {
          scope: 'http://localhost:5173/firebase-cloud-messaging-push-scope',
          active: { scriptURL: 'http://localhost:5173/firebase-messaging-sw.js' },
          unregister: scopedMessagingUnregister,
        },
      ]),
    }

    const cachesApi = {
      keys: vi.fn().mockResolvedValue([
        'civic-connect-app-v1',
        'civic-connect-runtime-v1',
        'osm-map-tiles',
      ]),
      delete: vi.fn().mockResolvedValue(true),
    }

    const registerSWMock = vi.fn()

    initPWA({
      registerSWFn: registerSWMock,
      isDev: true,
      serviceWorker,
      cachesApi,
    })

    // Wait for fire-and-forget cleanup in dev mode to settle
    await vi.waitFor(() => {
      expect(rootMessagingUnregister).toHaveBeenCalledTimes(1)
      expect(cachesApi.delete).toHaveBeenCalledWith('civic-connect-app-v1')
      expect(cachesApi.delete).toHaveBeenCalledWith('civic-connect-runtime-v1')
    })

    expect(registerSWMock).not.toHaveBeenCalled()
    expect(scopedMessagingUnregister).not.toHaveBeenCalled()
    expect(cachesApi.delete).not.toHaveBeenCalledWith('osm-map-tiles')
  })

  it('also unregisters stale root /sw.js in dev mode when includePwaSw is enabled', async () => {
    const rootPwaUnregister = vi.fn().mockResolvedValue(true)
    const scopedMessagingUnregister = vi.fn().mockResolvedValue(true)

    await cleanupLegacyRootServiceWorkers({
      serviceWorker: {
        getRegistrations: vi.fn().mockResolvedValue([
          {
            scope: 'http://localhost:5173/',
            active: { scriptURL: 'http://localhost:5173/sw.js' },
            unregister: rootPwaUnregister,
          },
          {
            scope: 'http://localhost:5173/firebase-cloud-messaging-push-scope',
            active: { scriptURL: 'http://localhost:5173/firebase-messaging-sw.js' },
            unregister: scopedMessagingUnregister,
          },
        ]),
      },
      cachesApi: null,
      includePwaSw: true,
    })

    expect(rootPwaUnregister).toHaveBeenCalledTimes(1)
    expect(scopedMessagingUnregister).not.toHaveBeenCalled()
  })

  it('preserves root /sw.js and mid-migration root registrations when includePwaSw=false', async () => {
    const rootMessagingUnregister = vi.fn().mockResolvedValue(true)
    const midUpgradeWaitingUnregister = vi.fn().mockResolvedValue(true)
    const rootPwaUnregister = vi.fn().mockResolvedValue(true)

    // 1. Standalone legacy root firebase-messaging-sw.js -> unregistered
    await cleanupLegacyRootServiceWorkers({
      serviceWorker: {
        getRegistrations: vi.fn().mockResolvedValue([
          {
            scope: 'https://civicconnect.example/',
            waiting: { scriptURL: 'https://civicconnect.example/firebase-messaging-sw.js' },
            unregister: rootMessagingUnregister,
          },
        ]),
      },
      cachesApi: null,
      includePwaSw: false,
    })
    expect(rootMessagingUnregister).toHaveBeenCalledTimes(1)

    // 2. Single root registration currently upgrading from firebase-messaging-sw.js to /sw.js -> preserved
    await cleanupLegacyRootServiceWorkers({
      serviceWorker: {
        getRegistrations: vi.fn().mockResolvedValue([
          {
            scope: 'https://civicconnect.example/',
            active: { scriptURL: 'https://civicconnect.example/firebase-messaging-sw.js' },
            waiting: { scriptURL: 'https://civicconnect.example/sw.js' },
            unregister: midUpgradeWaitingUnregister,
          },
        ]),
      },
      cachesApi: null,
      includePwaSw: false,
    })
    expect(midUpgradeWaitingUnregister).not.toHaveBeenCalled()

    // 3. Migrated root /sw.js registration -> preserved
    await cleanupLegacyRootServiceWorkers({
      serviceWorker: {
        getRegistrations: vi.fn().mockResolvedValue([
          {
            scope: 'https://civicconnect.example/',
            active: { scriptURL: 'https://civicconnect.example/sw.js' },
            unregister: rootPwaUnregister,
          },
        ]),
      },
      cachesApi: null,
      includePwaSw: false,
    })
    expect(rootPwaUnregister).not.toHaveBeenCalled()
  })

  it('prevents regression to competing root-scope service workers in entry and config files', () => {
    const rootDir = resolve(import.meta.dirname, '../..')
    const mainSrc = readFileSync(resolve(rootDir, 'src/main.jsx'), 'utf8')
    const viteConfigSrc = readFileSync(resolve(rootDir, 'vite.config.js'), 'utf8')
    const messagingSwSrc = readFileSync(
      resolve(rootDir, 'public/firebase-messaging-sw.js'),
      'utf8'
    )
    const offlineSyncSwSrc = readFileSync(
      resolve(rootDir, 'public/sw-offline-sync.js'),
      'utf8'
    )

    // Entry point must not register /firebase-messaging-sw.js alongside VitePWA
    expect(mainSrc).not.toMatch(/register\(\s*['"]\/firebase-messaging-sw\.js/)

    // VitePWA must use prompt updates rather than forcing automatic reloads
    expect(viteConfigSrc).toContain("registerType: 'prompt'")
    expect(viteConfigSrc).not.toContain("registerType: 'autoUpdate'")
    expect(viteConfigSrc).toContain('/sw-offline-sync.js')

    // FCM SW must not hijack fetch requests or claim clients unconditionally
    expect(messagingSwSrc).not.toContain('clients.claim()')
    expect(messagingSwSrc).not.toMatch(/addEventListener\(\s*['"]fetch['"]/)
    expect(messagingSwSrc).toContain('isLegacyRootScope')

    // Background sync listener for offline complaints is preserved on /sw.js
    expect(offlineSyncSwSrc).toContain('civic-connect-offline-complaints')
    expect(offlineSyncSwSrc).toContain('CIVIC_OFFLINE_SYNC')
  })

  it('executes sw-offline-sync.js handlers for background sync and legacy cache cleanup', async () => {
    const rootDir = resolve(import.meta.dirname, '../..')
    const offlineSyncSwSrc = readFileSync(
      resolve(rootDir, 'public/sw-offline-sync.js'),
      'utf8'
    )

    const listeners = {}
    const postMessage = vi.fn()
    const deleteCache = vi.fn().mockResolvedValue(true)
    const mockSelf = {
      addEventListener: (type, fn) => {
        listeners[type] = fn
      },
      clients: {
        matchAll: vi.fn().mockResolvedValue([{ postMessage }]),
      },
    }
    const mockCaches = {
      keys: vi.fn().mockResolvedValue([
        'civic-connect-app-v1',
        'civic-connect-runtime-v1',
        'osm-map-tiles',
      ]),
      delete: deleteCache,
    }

    const runner = new Function('self', 'caches', offlineSyncSwSrc)
    runner(mockSelf, mockCaches)

    const waitPromises = []
    listeners.activate({ waitUntil: (p) => waitPromises.push(p) })
    listeners.sync({
      tag: 'civic-connect-offline-complaints',
      waitUntil: (p) => waitPromises.push(p),
    })
    await Promise.all(waitPromises)

    expect(deleteCache).toHaveBeenCalledWith('civic-connect-app-v1')
    expect(deleteCache).toHaveBeenCalledWith('civic-connect-runtime-v1')
    expect(deleteCache).not.toHaveBeenCalledWith('osm-map-tiles')
    expect(postMessage).toHaveBeenCalledWith({
      type: 'CIVIC_OFFLINE_SYNC',
      tag: 'civic-connect-offline-complaints',
    })
  })

  it('executes firebase-messaging-sw.js safely under /firebase-cloud-messaging-push-scope and cleans up only on legacy root scope', async () => {
    const rootDir = resolve(import.meta.dirname, '../..')
    const messagingSwSrc = readFileSync(
      resolve(rootDir, 'public/firebase-messaging-sw.js'),
      'utf8'
    )

    const runWithScope = async (scope, extraRegistrationProps = {}) => {
      const listeners = {}
      const skipWaiting = vi.fn()
      const unregister = vi.fn().mockResolvedValue(true)
      const deleteCache = vi.fn().mockResolvedValue(true)
      const mockSelf = {
        location: { search: '?messagingSenderId=123456' },
        registration: {
          scope,
          unregister,
          showNotification: vi.fn(),
          ...extraRegistrationProps,
        },
        skipWaiting,
        addEventListener: (type, fn) => {
          listeners[type] = fn
        },
      }
      const mockFirebase = {
        apps: [],
        initializeApp: vi.fn(() => {
          mockFirebase.apps.push({})
        }),
        messaging: vi.fn(() => ({
          onBackgroundMessage: vi.fn(),
        })),
      }
      const mockCaches = {
        keys: vi.fn().mockResolvedValue(['civic-connect-app-v1', 'osm-map-tiles']),
        delete: deleteCache,
      }

      const runner = new Function(
        'self',
        'importScripts',
        'firebase',
        'clients',
        'caches',
        messagingSwSrc
      )
      runner(mockSelf, vi.fn(), mockFirebase, { matchAll: vi.fn() }, mockCaches)

      expect(listeners.fetch).toBeUndefined()
      const waitPromises = []
      listeners.install?.({})
      listeners.activate?.({ waitUntil: (p) => waitPromises.push(p) })
      await Promise.all(waitPromises)

      return { skipWaiting, unregister, deleteCache }
    }

    const dedicatedScope = await runWithScope(
      'https://civic-connect.example/firebase-cloud-messaging-push-scope'
    )
    expect(dedicatedScope.skipWaiting).not.toHaveBeenCalled()
    expect(dedicatedScope.unregister).not.toHaveBeenCalled()
    expect(dedicatedScope.deleteCache).not.toHaveBeenCalled()

    const legacyRoot = await runWithScope('https://civic-connect.example/')
    expect(legacyRoot.skipWaiting).toHaveBeenCalledTimes(1)
    expect(legacyRoot.unregister).toHaveBeenCalledTimes(1)
    expect(legacyRoot.deleteCache).toHaveBeenCalledWith('civic-connect-app-v1')
    expect(legacyRoot.deleteCache).not.toHaveBeenCalledWith('osm-map-tiles')

    // If /sw.js is already waiting/installing on the root scope, do not unregister the root registration
    const legacyRootWithWaitingPwa = await runWithScope('https://civic-connect.example/', {
      waiting: { scriptURL: 'https://civic-connect.example/sw.js' },
    })
    expect(legacyRootWithWaitingPwa.unregister).not.toHaveBeenCalled()
    expect(legacyRootWithWaitingPwa.deleteCache).toHaveBeenCalledWith('civic-connect-app-v1')
  })
})
