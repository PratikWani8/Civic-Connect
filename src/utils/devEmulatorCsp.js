const DEFAULT_EMULATOR_PORTS = {
  auth: 9099,
  firestore: 8080,
  storage: 9199,
}

function appendOriginsToDirective(cspContent, directiveName, origins) {
  const pattern = new RegExp(`(${directiveName}\\s+[^;]*)(;)`, 'i')
  return cspContent.replace(pattern, (_match, prefix, semicolon) => {
    const existingTokens = new Set(prefix.trim().split(/\s+/))
    const additions = origins.filter((origin) => !existingTokens.has(origin))
    if (additions.length === 0) return `${prefix}${semicolon}`
    return `${prefix} ${additions.join(' ')}${semicolon}`
  })
}

/**
 * Allows local Firebase emulator origins in the CSP <meta> tag ONLY while
 * running Vite's development server (`command === 'serve'`) with
 * `VITE_USE_EMULATORS=true`. Production builds always return `html` unchanged.
 */
export function applyDevEmulatorCsp(
  html,
  { isDevServer = false, useEmulators = false, emulators = {} } = {}
) {
  if (!isDevServer || !useEmulators || typeof html !== 'string') {
    return html
  }

  const authPort = emulators?.auth?.port ?? DEFAULT_EMULATOR_PORTS.auth
  const firestorePort = emulators?.firestore?.port ?? DEFAULT_EMULATOR_PORTS.firestore
  const storagePort = emulators?.storage?.port ?? DEFAULT_EMULATOR_PORTS.storage

  const connectOrigins = [
    `http://127.0.0.1:${authPort}`,
    `http://localhost:${authPort}`,
    `http://127.0.0.1:${firestorePort}`,
    `http://localhost:${firestorePort}`,
    `http://127.0.0.1:${storagePort}`,
    `http://localhost:${storagePort}`,
  ]

  const storageOrigins = [
    `http://127.0.0.1:${storagePort}`,
    `http://localhost:${storagePort}`,
  ]

  return html.replace(
    /(<meta[^>]+http-equiv=(?:"Content-Security-Policy"|'Content-Security-Policy')[^>]*\bcontent=)(?:"([^"]*)"|'([^']*)')([^>]*>)/i,
    (_fullMatch, beforeAttr, doubleQuoted, singleQuoted, after) => {
      const quote = doubleQuoted !== undefined ? '"' : "'"
      const cspContent = doubleQuoted ?? singleQuoted ?? ''
      let updated = appendOriginsToDirective(cspContent, 'connect-src', connectOrigins)
      updated = appendOriginsToDirective(updated, 'img-src', storageOrigins)
      updated = appendOriginsToDirective(updated, 'media-src', storageOrigins)
      return `${beforeAttr}${quote}${updated}${quote}${after}`
    }
  )
}
