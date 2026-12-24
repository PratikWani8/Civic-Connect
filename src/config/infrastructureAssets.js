export const INFRASTRUCTURE_CATEGORIES = [
  { id: 'streetlight', label: 'Streetlights' },
  { id: 'bench', label: 'Public Benches' },
  { id: 'bus_stop', label: 'Bus Stops' },
  { id: 'drainage', label: 'Drainage Infrastructure' },
  { id: 'public_toilet', label: 'Public Toilets' },
  { id: 'park_facility', label: 'Public Parks & Facilities' },
  { id: 'other', label: 'Other Municipal Infrastructure' },
]

export const INFRASTRUCTURE_CATEGORY_MAP = Object.fromEntries(
  INFRASTRUCTURE_CATEGORIES.map((c) => [c.id, c])
)

export const OPERATIONAL_STATUSES = [
  { id: 'operational', label: 'Operational', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { id: 'needs_maintenance', label: 'Needs Maintenance', badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  { id: 'under_repair', label: 'Under Repair', badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
  { id: 'out_of_service', label: 'Out of Service', badgeClass: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
  { id: 'decommissioned', label: 'Decommissioned', badgeClass: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
]

export const OPERATIONAL_STATUS_MAP = Object.fromEntries(
  OPERATIONAL_STATUSES.map((s) => [s.id, s])
)

export const INSPECTION_CONDITIONS = [
  { id: 'excellent', label: 'Excellent' },
  { id: 'good', label: 'Good' },
  { id: 'fair', label: 'Fair' },
  { id: 'poor', label: 'Poor' },
  { id: 'critical', label: 'Critical' },
  { id: 'not_assessed', label: 'Not Assessed' },
]

export const INSPECTION_CONDITION_MAP = Object.fromEntries(
  INSPECTION_CONDITIONS.map((c) => [c.id, c])
)

export const INSPECTION_VERIFICATION_STATUSES = [
  { id: 'pending', label: 'Pending', badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  { id: 'verified', label: 'Verified', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { id: 'rejected', label: 'Rejected', badgeClass: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
]

export const INSPECTION_VERIFICATION_MAP = Object.fromEntries(
  INSPECTION_VERIFICATION_STATUSES.map((s) => [s.id, s])
)

export const QR_CODE_STATUSES = [
  { id: 'active', label: 'Active' },
  { id: 'deactivated', label: 'Deactivated' },
  { id: 'regenerated', label: 'Regenerated' },
]
