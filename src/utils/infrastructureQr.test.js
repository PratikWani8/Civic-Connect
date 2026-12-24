import { describe, it, expect } from 'vitest'
import {
  isValidAssetCode,
  buildPublicAssetUrl,
  generateAssetCode,
  generateQrCodeId,
  filterPublicAssetFields,
  filterPublicInspectionFields,
} from './infrastructureQr'

describe('infrastructureQr', () => {
  it('validates valid and invalid asset codes', () => {
    expect(isValidAssetCode('AST-2026-1042')).toBe(true)
    expect(isValidAssetCode('POLE-42')).toBe(true)
    expect(isValidAssetCode('')).toBe(false)
    expect(isValidAssetCode('ab')).toBe(false)
    expect(isValidAssetCode('BAD CODE!')).toBe(false)
  })

  it('generates unique-format asset codes and QR IDs', () => {
    const code = generateAssetCode('STR')
    expect(code.startsWith('STR-')).toBe(true)
    expect(isValidAssetCode(code)).toBe(true)
    expect(generateQrCodeId().startsWith('QR-')).toBe(true)
  })

  it('builds stable public infrastructure URL', () => {
    expect(buildPublicAssetUrl('ast-2026-0001', 'https://civic.example.org')).toBe(
      'https://civic.example.org/infrastructure/AST-2026-0001'
    )
  })

  it('strips private fields from public asset profile', () => {
    const publicAsset = filterPublicAssetFields({
      id: 'doc-1',
      assetCode: 'AST-2026-0001',
      name: 'Main St Streetlight',
      category: 'streetlight',
      createdBy: 'admin-secret-uid',
      internalNotes: 'Do not expose',
    })
    expect(publicAsset.assetCode).toBe('AST-2026-0001')
    expect(publicAsset.createdBy).toBeUndefined()
    expect(publicAsset.internalNotes).toBeUndefined()
  })

  it('excludes pending or rejected inspections from public output', () => {
    expect(
      filterPublicInspectionFields({ id: 'i-1', verificationStatus: 'pending', findings: 'Draft' })
    ).toBeNull()
    expect(
      filterPublicInspectionFields({ id: 'i-2', verificationStatus: 'rejected', findings: 'Bad' })
    ).toBeNull()
    const verified = filterPublicInspectionFields({
      id: 'i-3',
      assetId: 'doc-1',
      verificationStatus: 'verified',
      condition: 'good',
      inspectedBy: 'officer-uid',
    })
    expect(verified).not.toBeNull()
    expect(verified.inspectedBy).toBeUndefined()
  })
})
