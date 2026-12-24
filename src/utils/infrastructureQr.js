import QRCode from 'qrcode'

const ASSET_CODE_REGEX = /^[A-Z0-9][A-Z0-9-]{3,31}$/

export function generateAssetCode(prefix = 'AST') {
  const year = new Date().getFullYear()
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `${prefix}-${year}-${rand}`
}

export function generateQrCodeId() {
  return `QR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

export function isValidAssetCode(code) {
  if (typeof code !== 'string') return false
  return ASSET_CODE_REGEX.test(code.trim().toUpperCase())
}

export function buildPublicAssetUrl(assetCode, origin = typeof window !== 'undefined' ? window.location.origin : '') {
  const safeCode = encodeURIComponent(String(assetCode || '').trim().toUpperCase())
  return `${origin}/infrastructure/${safeCode}`
}

export async function generateQrPngDataUrl(assetCode, options = {}) {
  const url = buildPublicAssetUrl(assetCode, options.origin)
  return QRCode.toDataURL(url, {
    width: options.width || 320,
    margin: 2,
    errorCorrectionLevel: 'M',
  })
}

export async function generateQrSvgString(assetCode, options = {}) {
  const url = buildPublicAssetUrl(assetCode, options.origin)
  return QRCode.toString(url, {
    type: 'svg',
    margin: 2,
    errorCorrectionLevel: 'M',
  })
}

/**
 * Strips private/internal fields before presenting an asset on the public profile.
 */
export function filterPublicAssetFields(asset) {
  if (!asset) return null
  return {
    id: asset.id,
    assetCode: asset.assetCode,
    name: asset.name,
    category: asset.category,
    description: asset.description || '',
    location: asset.location || '',
    coordinates: asset.coordinates || null,
    operationalStatus: asset.operationalStatus || 'operational',
    installationDate: asset.installationDate || null,
    qrCodeStatus: asset.qrCodeStatus || 'active',
    updatedAt: asset.updatedAt || null,
  }
}

/**
 * Filters inspection records to verified, public-safe fields only.
 */
export function filterPublicInspectionFields(inspection) {
  if (!inspection || inspection.verificationStatus !== 'verified') return null
  return {
    id: inspection.id,
    assetId: inspection.assetId,
    inspectionDate: inspection.inspectionDate || inspection.createdAt || null,
    condition: inspection.condition || 'not_assessed',
    operationalStatus: inspection.operationalStatus || 'operational',
    description: inspection.description || '',
    findings: inspection.findings || '',
    photographs: Array.isArray(inspection.photographs) ? inspection.photographs : [],
    verificationStatus: 'verified',
  }
}
