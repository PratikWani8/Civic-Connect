import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { applyDevEmulatorCsp } from './devEmulatorCsp'

const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8')
const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase.json'), 'utf8')
)

describe('Development Emulator Content Security Policy', () => {
  it('allows exact local Firebase emulator origins in connect-src only during dev serve with VITE_USE_EMULATORS=true', () => {
    const transformed = applyDevEmulatorCsp(indexHtml, {
      isDevServer: true,
      useEmulators: true,
      emulators: firebaseConfig.emulators,
    })

    const cspMatch = transformed.match(/content="([^"]+)"/)
    expect(cspMatch).not.toBeNull()
    const csp = cspMatch[1]

    const connectDirective = csp
      .split(';')
      .find((part) => part.trim().startsWith('connect-src'))
    expect(connectDirective).toBeDefined()
    expect(connectDirective).toContain('http://127.0.0.1:9099')
    expect(connectDirective).toContain('http://127.0.0.1:8080')
    expect(connectDirective).toContain('http://127.0.0.1:9199')
    expect(connectDirective).toContain('http://localhost:9099')
    expect(connectDirective).toContain('http://localhost:8080')
    expect(connectDirective).toContain('http://localhost:9199')
    expect(connectDirective).not.toMatch(/\s\*(?:\s|$)/)

    // Strict directives remain enforced
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
    expect(csp).toContain("form-action 'self'")
  })

  it('keeps production CSP completely untouched when VITE_USE_EMULATORS is false or during production builds', () => {
    const devWithoutEmulators = applyDevEmulatorCsp(indexHtml, {
      isDevServer: true,
      useEmulators: false,
      emulators: firebaseConfig.emulators,
    })
    expect(devWithoutEmulators).toBe(indexHtml)

    const prodBuildEvenWithEmulatorFlag = applyDevEmulatorCsp(indexHtml, {
      isDevServer: false,
      useEmulators: true,
      emulators: firebaseConfig.emulators,
    })
    expect(prodBuildEvenWithEmulatorFlag).toBe(indexHtml)
    expect(prodBuildEvenWithEmulatorFlag).not.toContain('127.0.0.1:9099')
    expect(prodBuildEvenWithEmulatorFlag).not.toContain('127.0.0.1:8080')
    expect(prodBuildEvenWithEmulatorFlag).not.toContain('127.0.0.1:9199')
  })
})
