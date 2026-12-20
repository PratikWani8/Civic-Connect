export const BARRIER_CATEGORIES = [
  { id: 'blocked_sidewalk', label: 'Blocked or Obstructed Sidewalk', color: '#dc2626', wheelchairImpact: 3, stairImpact: 1, obstructionImpact: 3 },
  { id: 'missing_ramp', label: 'Missing Wheelchair Ramp', color: '#ea580c', wheelchairImpact: 3, stairImpact: 2, obstructionImpact: 1 },
  { id: 'damaged_ramp', label: 'Damaged Wheelchair Ramp', color: '#d97706', wheelchairImpact: 2, stairImpact: 1, obstructionImpact: 1 },
  { id: 'broken_footpath', label: 'Broken or Uneven Footpath', color: '#b45309', wheelchairImpact: 2, stairImpact: 0, obstructionImpact: 2 },
  { id: 'tactile_paving', label: 'Damaged or Missing Tactile Paving', color: '#7c3aed', wheelchairImpact: 1, stairImpact: 0, obstructionImpact: 1 },
  { id: 'inaccessible_crossing', label: 'Inaccessible Pedestrian Crossing', color: '#0284c7', wheelchairImpact: 2, stairImpact: 0, obstructionImpact: 2 },
  { id: 'missing_curb_cut', label: 'Missing Curb Cut', color: '#0d9488', wheelchairImpact: 3, stairImpact: 0, obstructionImpact: 1 },
  { id: 'stair_only', label: 'Stair-Only Pedestrian Access', color: '#be123c', wheelchairImpact: 3, stairImpact: 3, obstructionImpact: 0 },
  { id: 'construction_obstruction', label: 'Construction Pedestrian Obstruction', color: '#ca8a04', wheelchairImpact: 2, stairImpact: 1, obstructionImpact: 3 },
  { id: 'other', label: 'Other Accessibility Barrier', color: '#475569', wheelchairImpact: 1, stairImpact: 1, obstructionImpact: 1 },
]

export const BARRIER_CATEGORY_MAP = Object.fromEntries(
  BARRIER_CATEGORIES.map((c) => [c.id, c])
)

export const BARRIER_SEVERITIES = [
  { id: 'critical', label: 'Critical', weight: 40, badgeClass: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800' },
  { id: 'high', label: 'High', weight: 25, badgeClass: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-800' },
  { id: 'medium', label: 'Medium', weight: 12, badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800' },
  { id: 'low', label: 'Low', weight: 5, badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-800' },
]

export const BARRIER_SEVERITY_MAP = Object.fromEntries(
  BARRIER_SEVERITIES.map((s) => [s.id, s])
)

export const BARRIER_VERIFICATION_STATUSES = [
  { id: 'pending', label: 'Pending Verification', badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  { id: 'verified', label: 'Verified', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { id: 'rejected', label: 'Rejected', badgeClass: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
  { id: 'requires_revalidation', label: 'Requires Revalidation', badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300' },
]

export const BARRIER_VERIFICATION_MAP = Object.fromEntries(
  BARRIER_VERIFICATION_STATUSES.map((s) => [s.id, s])
)

export const BARRIER_RESOLUTION_STATUSES = [
  { id: 'reported', label: 'Reported', badgeClass: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200' },
  { id: 'pending_verification', label: 'Pending Verification', badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  { id: 'verified', label: 'Verified', badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
  { id: 'under_investigation', label: 'Under Investigation', badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300' },
  { id: 'resolution_in_progress', label: 'Resolution in Progress', badgeClass: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300' },
  { id: 'resolved', label: 'Resolved', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { id: 'rejected', label: 'Rejected', badgeClass: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
  { id: 'requires_revalidation', label: 'Requires Revalidation', badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300' },
]

export const BARRIER_RESOLUTION_MAP = Object.fromEntries(
  BARRIER_RESOLUTION_STATUSES.map((s) => [s.id, s])
)

export const ROUTE_PREFERENCES = [
  { id: 'wheelchair', label: 'Wheelchair-friendly routing' },
  { id: 'avoidStairs', label: 'Avoid stairs' },
  { id: 'avoidObstructions', label: 'Avoid sidewalk obstructions' },
  { id: 'fewerBarriers', label: 'Prefer fewer barriers' },
  { id: 'preferVerifiedInfo', label: 'Prefer routes with verified info' },
]

export const DEFAULT_ROUTE_PROXIMITY_METERS = 25

export const ACCESSIBILITY_ROUTE_DISCLAIMER =
  'No route is guaranteed to be fully wheelchair-accessible. Routes with zero reported barriers may still contain unreported obstacles. Always verify conditions on the ground.'

export const DEFAULT_OSRM_FOOT_URL =
  import.meta.env?.VITE_OSRM_FOOT_URL || 'https://router.project-osrm.org/route/v1/foot'
