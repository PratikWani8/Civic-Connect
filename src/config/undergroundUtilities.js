export const UTILITY_CATEGORIES = [
  { id: 'water', label: 'Water Pipelines', color: '#0284c7', dashArray: null },
  { id: 'drainage', label: 'Drainage & Sewer Networks', color: '#0d9488', dashArray: '8 4' },
  { id: 'electrical', label: 'Electrical Cables', color: '#d97706', dashArray: '4 4' },
  { id: 'gas', label: 'Gas Pipelines', color: '#dc2626', dashArray: null },
  { id: 'telecom', label: 'Telecommunications Cables', color: '#7c3aed', dashArray: '6 3 2 3' },
  { id: 'other', label: 'Other Underground Infrastructure', color: '#475569', dashArray: '2 4' },
]

export const UTILITY_CATEGORY_MAP = Object.fromEntries(
  UTILITY_CATEGORIES.map((category) => [category.id, category])
)

export const VERIFICATION_STATUSES = [
  { id: 'verified', label: 'Verified', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { id: 'estimated', label: 'Estimated', badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  { id: 'unverified', label: 'Unverified', badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300' },
]

export const VERIFICATION_STATUS_MAP = Object.fromEntries(
  VERIFICATION_STATUSES.map((status) => [status.id, status])
)

export const EXCAVATION_STATUSES = [
  { id: 'proposed', label: 'Proposed' },
  { id: 'approved', label: 'Approved' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'on_hold', label: 'On Hold' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
]

export const CONFLICT_STATUSES = [
  { id: 'detected', label: 'Detected', badgeClass: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200' },
  { id: 'under_investigation', label: 'Under Investigation', badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
  { id: 'mitigation_required', label: 'Mitigation Required', badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300' },
  { id: 'cleared_after_inspection', label: 'Cleared After Inspection', badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300' },
  { id: 'resolved', label: 'Resolved', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { id: 'dismissed', label: 'Dismissed', badgeClass: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
]

export const CONFLICT_STATUS_MAP = Object.fromEntries(
  CONFLICT_STATUSES.map((status) => [status.id, status])
)

export const RISK_LEVELS = [
  { id: 'critical', label: 'Critical', color: '#dc2626', badgeClass: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800' },
  { id: 'high', label: 'High', color: '#ea580c', badgeClass: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-800' },
  { id: 'medium', label: 'Medium', color: '#d97706', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800' },
  { id: 'low', label: 'Low', color: '#0284c7', badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-800' },
  { id: 'needs_review', label: 'Needs Review', color: '#7c3aed', badgeClass: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-900/40 dark:text-violet-300 dark:border-violet-800' },
]

export const RISK_LEVEL_MAP = Object.fromEntries(
  RISK_LEVELS.map((level) => [level.id, level])
)

export const MUNICIPAL_DEPARTMENTS = [
  'Water Supply',
  'Drainage & Sewerage',
  'Electricity & Power',
  'Gas Distribution',
  'Telecommunications',
  'Public Works / Roads',
  'Urban Planning',
  'Other',
]

export const DEFAULT_RISK_CONFIG = {
  safetyBufferMeters: 5,
  highProximityMeters: 2,
  depthClearanceMarginMeters: 0.5,
  lowProximityMeters: 15,
  categoryBufferOverrides: {
    gas: 8,
    electrical: 6,
    water: 5,
    drainage: 5,
    telecom: 3,
    other: 5,
  },
}

export const CONFLICT_DISCLAIMER =
  'Automated spatial detection identifies potential overlaps or proximity risks based on registered records. It does not prove physical damage will occur and must be verified with field inspection before excavation.'

export const STATUSES_REQUIRING_REASON = new Set(['dismissed', 'cleared_after_inspection'])
