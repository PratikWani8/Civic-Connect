export const DEFAULT_RISK_WEIGHTS = {
  recurrenceFrequency: 0.25,
  postResolutionRecurrence: 0.20,
  unresolvedDuration: 0.15,
  historicalSeverity: 0.15,
  recentFrequency: 0.15,
  maintenanceHistory: 0.10,
}

export const RISK_THRESHOLDS = [
  { id: 'CRITICAL', label: 'Critical', min: 80, max: 100, color: '#dc2626', badgeClass: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800' },
  { id: 'HIGH', label: 'High', min: 60, max: 79, color: '#ea580c', badgeClass: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-800' },
  { id: 'MODERATE', label: 'Moderate', min: 30, max: 59, color: '#d97706', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800' },
  { id: 'LOW', label: 'Low', min: 0, max: 29, color: '#059669', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800' },
]

export const RISK_LEVEL_MAP = Object.fromEntries(
  RISK_THRESHOLDS.map((t) => [t.id, t])
)

export const RECOMMENDATION_STATUSES = [
  { id: 'generated', label: 'Generated', badgeClass: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200' },
  { id: 'under_review', label: 'Under Review', badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
  { id: 'approved', label: 'Approved', badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300' },
  { id: 'inspection_scheduled', label: 'Inspection Scheduled', badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300' },
  { id: 'maintenance_in_progress', label: 'Maintenance In Progress', badgeClass: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300' },
  { id: 'completed', label: 'Completed', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { id: 'rejected', label: 'Rejected', badgeClass: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
  { id: 'deferred', label: 'Deferred', badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
]

export const RECOMMENDATION_STATUS_MAP = Object.fromEntries(
  RECOMMENDATION_STATUSES.map((s) => [s.id, s])
)

export const MAINTENANCE_ACTION_MAP = {
  road: 'Schedule road condition inspection and sub-base evaluation',
  drainage: 'Inspect drainage infrastructure and clear blockages',
  streetlight: 'Schedule electrical circuit and fixture inspection',
  water: 'Recommend pipeline pressure and leakage inspection',
  waste: 'Review collection frequency and container capacity',
  default: 'Schedule targeted preventive infrastructure inspection',
}

export const ASSESSMENT_VERSION = '1.0'

export const MAINTENANCE_DISCLAIMER =
  'Infrastructure risk scores highlight recurring patterns from historical reports to help prioritize inspections. They do not guarantee future infrastructure failure.'
