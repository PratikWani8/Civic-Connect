function toMillis(value) {
  if (!value) return null
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.toDate === 'function') return value.toDate().getTime()
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const parsed = new Date(value).getTime()
  return Number.isFinite(parsed) ? parsed : null
}

export function filterAnalyticsComplaints(complaints = [], filters = {}) {
  const start = filters.startDate ? new Date(`${filters.startDate}T00:00:00`).getTime() : null
  const end = filters.endDate ? new Date(`${filters.endDate}T23:59:59.999`).getTime() : null

  return complaints.filter((complaint) => {
    if (!complaint || typeof complaint !== 'object') return false
    const created = toMillis(complaint.createdAt)
    if (start !== null && (created === null || created < start)) return false
    if (end !== null && (created === null || created > end)) return false
    if (filters.department && filters.department !== 'all' &&
        (complaint.department || 'Unassigned') !== filters.department) return false
    if (filters.category && filters.category !== 'all' &&
        (complaint.category || 'Uncategorized') !== filters.category) return false
    return true
  })
}


function groupMetrics(complaints, field) {
  const groups = new Map()
  for (const complaint of complaints) {
    const key = complaint[field] || (field === 'department' ? 'Unassigned' : 'Uncategorized')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(complaint)
  }
  return Array.from(groups, ([name, items]) => ({
    name,
    total: items.length,
    resolved: items.filter((item) => String(item.status || '').toLowerCase() === 'resolved').length,
    pending: items.filter((item) => ['pending', 'in progress', 'reopened', 'pending verification', 'disputed'].includes(String(item.status || '').toLowerCase())).length,
  })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
}

export function calculateDepartmentAnalytics(complaints = []) {
  const records = Array.isArray(complaints) ? complaints.filter((item) => item && typeof item === 'object') : []
  const resolved = records.filter((item) => String(item.status || '').toLowerCase() === 'resolved')
  const pending = records.filter((item) => ['pending', 'in progress', 'reopened', 'pending verification', 'disputed'].includes(String(item.status || '').toLowerCase()))

  const durations = resolved.map((item) => {
    const created = toMillis(item.createdAt)
    const completed = toMillis(item.resolvedAt) || toMillis(item.updatedAt)
    return created !== null && completed !== null && completed >= created ? (completed - created) / 3600000 : null
  }).filter((value) => value !== null)

  return {
    total: records.length,
    resolved: resolved.length,
    pending: pending.length,
    reopened: null,
    resolutionRate: records.length ? Math.round(resolved.length / records.length * 1000) / 10 : null,
    reopenedRate: null,
    averageResolutionHours: durations.length
      ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length * 10) / 10
      : null,
    departments: groupMetrics(records, 'department'),
    categories: groupMetrics(records, 'category'),
    wards: groupMetrics(records, 'ward'),
  }
}

export function buildResolutionTrends(complaints = [], period = 'weekly') {
  const buckets = new Map()
  for (const item of complaints) {
    const created = toMillis(item.createdAt)
    if (created === null) continue
    const date = new Date(created)
    let key
    if (period === 'monthly') {
      key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    } else {
      const day = new Date(date.getFullYear(), date.getMonth(), date.getDate())
      day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
      key = day.toISOString().slice(0, 10)
    }
    if (!buckets.has(key)) buckets.set(key, { period: key, reported: 0, resolved: 0 })
    buckets.get(key).reported += 1
    if (String(item.status || '').toLowerCase() === 'resolved') buckets.get(key).resolved += 1
  }
  return Array.from(buckets.values()).sort((a, b) => a.period.localeCompare(b.period))
}

function csvCell(value) {
  const text = String(value ?? '')
  return `"${(/^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replace(/"/g, '""')}"`
}

export function analyticsToCsv(complaints = []) {
  const headers = ['Complaint ID', 'Department', 'Category', 'Ward', 'Status', 'Created At', 'Resolved At']
  const rows = complaints.map((item) => [
    item.id, item.department, item.category, item.ward, item.status,
    item.createdAt?.toDate?.()?.toISOString?.() || item.createdAt || '',
    item.resolvedAt?.toDate?.()?.toISOString?.() || item.resolvedAt || '',
  ])
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
}