import { parseTimestamp } from './sla'
import { DEPARTMENT_CONFIG, normalizeDepartmentKey, DEPARTMENT_KEYS } from './departmentCrests'

export const OPEN_TICKET_STATUSES = ['Pending', 'In Progress', 'Reopened']
const configuredThreshold = Number(import.meta.env.VITE_DEPARTMENT_WORKLOAD_THRESHOLD)
export const DEPARTMENT_WORKLOAD_THRESHOLD = Number.isFinite(configuredThreshold) && configuredThreshold > 0 ? configuredThreshold : 20

export const SEVERITY_WEIGHTS = {
  Urgent: 5,
  High: 3,
  Medium: 2,
  Low: 1,
}

export function getComplaintWorkloadPoints(complaint, nowMs = Date.now()) {
  const severity =
    complaint?.severity ||
    complaint?.priority ||
    complaint?.triageResult?.severity ||
    'Medium'

  const severityPoints = SEVERITY_WEIGHTS[severity] || SEVERITY_WEIGHTS.Medium
  const createdMs = parseTimestamp(complaint?.createdAt)
  const ageHours = createdMs
    ? Math.max(0, nowMs - createdMs) / 3600000
    : 0

  const agePoints = Math.min(3, Math.floor(ageHours / 24))

  return {
    severityPoints,
    agePoints,
    ageHours,
    totalPoints: severityPoints + agePoints,
  }
}

export function getDepartmentWorkload(
  complaints = [],
  { threshold = DEPARTMENT_WORKLOAD_THRESHOLD, nowMs = Date.now() } = {}
) {
  const departments = new Map()

  for (const complaint of complaints) {
    if (!OPEN_TICKET_STATUSES.includes(complaint?.status)) continue
    if (typeof complaint.department !== 'string' || !complaint.department.trim()) continue

    const department = complaint.department.trim()
    const points = getComplaintWorkloadPoints(complaint, nowMs)
    const current = departments.get(department) || {
      department,
      count: 0,
      workloadScore: 0,
      highSeverityCount: 0,
      agingCount: 0,
    }

    current.count += 1
    current.workloadScore += points.totalPoints
    if (points.severityPoints >= SEVERITY_WEIGHTS.High) current.highSeverityCount += 1
    if (points.ageHours >= 24) current.agingCount += 1

    departments.set(department, current)
  }

  return [...departments.values()]
    .map((department) => ({
      ...department,
      workloadScore: Math.round(department.workloadScore * 10) / 10,
      isOverCapacity: department.count > threshold,
      isHighRisk: department.workloadScore > threshold * 3,
    }))
    .sort(
      (a, b) =>
        b.workloadScore - a.workloadScore ||
        b.count - a.count ||
        a.department.localeCompare(b.department)
    )
}

export function getDepartmentRecommendation(category, workload = [], threshold = DEPARTMENT_WORKLOAD_THRESHOLD) {
  const key = normalizeDepartmentKey('', category)
  if (!key || key === DEPARTMENT_KEYS.UNASSIGNED) return null

  const config = DEPARTMENT_CONFIG[key]
  if (!config) return null

  const department = config.shortName
  const current = workload.find(
    (item) => item.department.toLowerCase() === department.toLowerCase()
  )

  return {
    department,
    count: current?.count || 0,
    workloadScore: current?.workloadScore || 0,
    isOverCapacity: (current?.count || 0) > threshold,
    reason: current?.count > threshold
      ? 'Category match; department is above its workload threshold.'
      : 'Recommended from the complaint category.',
  }
}
