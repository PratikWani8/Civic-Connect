export const DEFAULT_MAINTENANCE_INTERVALS_DAYS = Object.freeze({
  Streetlight: 90,
  Road: 180,
  Drainage: 60,
  'Water Pipeline': 120,
  Sanitation: 30,
  'Municipal Facility': 90,
  Other: 120,
})

const CONDITION_WEIGHT = Object.freeze({
  Critical: 50,
  Poor: 35,
  Fair: 15,
  Good: 5,
  Excellent: 0,
})

export function daysBetween(fromIso, toDate = new Date()) {
  if (!fromIso) return null
  const from = new Date(fromIso)
  if (Number.isNaN(from.getTime())) return null
  return Math.max(0, Math.floor((toDate.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)))
}

export function computeNextDueDate(lastMaintenanceDate, intervalDays = 90) {
  const base = lastMaintenanceDate ? new Date(lastMaintenanceDate) : new Date()
  if (Number.isNaN(base.getTime())) return null
  const next = new Date(base.getTime() + Math.max(1, Number(intervalDays) || 90) * 24 * 60 * 60 * 1000)
  return next.toISOString().slice(0, 10)
}

export function buildMaintenanceIdempotencyKey(scheduleId, dueDate) {
  return `pm-${String(scheduleId).trim()}-${String(dueDate).trim()}`
}

export function scoreAssetForMaintenance(asset, config = {}, now = new Date()) {
  const intervalDays =
    Number(config.intervalDays) ||
    Number(asset.maintenanceIntervalDays) ||
    DEFAULT_MAINTENANCE_INTERVALS_DAYS[asset.category] ||
    90

  const repairCount = Array.isArray(asset.repairHistory) ? asset.repairHistory.length : 0
  const complaintCount = Array.isArray(asset.linkedComplaintIds) ? asset.linkedComplaintIds.length : 0
  const elapsedDays = daysBetween(asset.lastMaintenanceDate, now)
  const conditionScore = CONDITION_WEIGHT[asset.condition] ?? 10

  let score = conditionScore
  const reasons = []

  if (conditionScore >= 35) {
    reasons.push(`Condition is ${asset.condition}`)
  }
  if (complaintCount >= 3) {
    score += Math.min(30, complaintCount * 5)
    reasons.push(`${complaintCount} recurring linked complaints`)
  }
  if (repairCount >= 2) {
    score += Math.min(20, repairCount * 4)
    reasons.push(`${repairCount} historical repairs`)
  }
  if (elapsedDays !== null && elapsedDays >= intervalDays) {
    score += 30
    reasons.push(`${elapsedDays} days since last maintenance (interval: ${intervalDays}d)`)
  } else if (elapsedDays === null) {
    score += 15
    reasons.push('No recorded maintenance date')
  }

  const normalizedScore = Math.min(100, score)
  const recommended = normalizedScore >= (config.threshold ?? 40)

  return {
    assetId: asset.id || asset.assetId,
    assetCode: asset.assetId || asset.id,
    assetName: asset.name,
    category: asset.category,
    intervalDays,
    elapsedDays,
    score: normalizedScore,
    recommended,
    priority: normalizedScore >= 75 ? 'Critical' : normalizedScore >= 55 ? 'High' : 'Medium',
    reasons,
    suggestedDueDate: computeNextDueDate(asset.lastMaintenanceDate, intervalDays),
  }
}

export function generateMaintenanceRecommendations(assets = [], options = {}, now = new Date()) {
  return assets
    .filter((asset) => asset.status !== 'Archived')
    .map((asset) => scoreAssetForMaintenance(asset, options, now))
    .filter((item) => item.recommended)
    .sort((a, b) => b.score - a.score)
}
