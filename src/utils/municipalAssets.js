export const ASSET_CATEGORIES = Object.freeze([
  'Streetlight',
  'Road',
  'Drainage',
  'Water Pipeline',
  'Sanitation',
  'Municipal Facility',
  'Other',
])

export const ASSET_CONDITIONS = Object.freeze([
  'Excellent',
  'Good',
  'Fair',
  'Poor',
  'Critical',
])

export const ASSET_STATUSES = Object.freeze([
  'Active',
  'Under Maintenance',
  'Out of Service',
  'Archived',
])

export function generateAssetId(category = 'AST', now = new Date()) {
  const prefix = String(category)
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3)
    .toUpperCase() || 'AST'
  const yyyymm = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
  const token =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase()
      : Math.random().toString(16).slice(2, 6).toUpperCase()
  return `${prefix}-${yyyymm}-${token}`
}

export function validateAssetInput(input = {}) {
  if (!input.name || !String(input.name).trim()) {
    return { valid: false, error: 'Asset name is required.' }
  }
  if (!ASSET_CATEGORIES.includes(input.category)) {
    return { valid: false, error: 'Please select a valid asset category.' }
  }
  if (input.condition && !ASSET_CONDITIONS.includes(input.condition)) {
    return { valid: false, error: 'Invalid asset condition.' }
  }
  if (input.status && !ASSET_STATUSES.includes(input.status)) {
    return { valid: false, error: 'Invalid asset operational status.' }
  }
  if (input.latitude !== undefined && input.latitude !== null && input.latitude !== '') {
    const lat = Number(input.latitude)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return { valid: false, error: 'Latitude must be between -90 and 90.' }
    }
  }
  if (input.longitude !== undefined && input.longitude !== null && input.longitude !== '') {
    const lng = Number(input.longitude)
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      return { valid: false, error: 'Longitude must be between -180 and 180.' }
    }
  }
  return { valid: true }
}

export function filterAssets(assets = [], { search = '', category = 'All', status = 'All', ward = 'All' } = {}) {
  const q = String(search || '').trim().toLowerCase()
  return assets.filter((asset) => {
    if (category !== 'All' && asset.category !== category) return false
    if (status !== 'All' && asset.status !== status) return false
    if (ward !== 'All' && asset.wardId !== ward && asset.ward !== ward) return false
    if (!q) return true
    return (
      String(asset.assetId || '').toLowerCase().includes(q) ||
      String(asset.name || '').toLowerCase().includes(q) ||
      String(asset.department || '').toLowerCase().includes(q) ||
      String(asset.wardName || asset.wardId || '').toLowerCase().includes(q) ||
      String(asset.category || '').toLowerCase().includes(q)
    )
  })
}

export function summarizeAssetLifecycle(asset = {}) {
  const linkedComplaints = Array.isArray(asset.linkedComplaintIds) ? asset.linkedComplaintIds : []
  const workOrders = Array.isArray(asset.workOrderIds) ? asset.workOrderIds : []
  const history = Array.isArray(asset.repairHistory) ? asset.repairHistory : []
  return {
    complaintCount: linkedComplaints.length,
    workOrderCount: workOrders.length,
    repairCount: history.length,
    lastMaintenanceDate: asset.lastMaintenanceDate || null,
    nextScheduledMaintenanceDate: asset.nextScheduledMaintenanceDate || null,
    needsAttention: ['Poor', 'Critical'].includes(asset.condition) || linkedComplaints.length >= 3,
  }
}
