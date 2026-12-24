export const DEFAULT_INTELLIGENCE_CONFIG = {
  maxDistanceMeters: 250,
  maxTemporalDays: 21,
  minRelationshipScore: 0.45,
  minClusterSize: 2,
  weights: {
    semanticSimilarity: 0.35,
    geographicSimilarity: 0.30,
    temporalSimilarity: 0.20,
    categoryCompatibility: 0.15,
  },
  analysisVersion: '1.0',
}

export const CATEGORY_COMPATIBILITY_PAIRS = [
  ['water', 'road'],
  ['drainage', 'waterlogging'],
  ['drainage', 'road'],
  ['electrical', 'streetlight'],
  ['waste', 'sanitation'],
  ['water', 'drainage'],
]

export const INTERVENTION_TEMPLATES = {
  water: {
    title: 'Inspect affected water pipeline network',
    objective: 'Identify possible underground leaks or pressure failures before further surface damage.',
  },
  drainage: {
    title: 'Conduct drainage network inspection',
    objective: 'Clear blockages and verify flow capacity across connected outlets.',
  },
  road: {
    title: 'Investigate underlying utility and road sub-base',
    objective: 'Determine whether repeated surface deterioration stems from subsurface issues.',
  },
  electrical: {
    title: 'Inspect electrical connections and feeder lines',
    objective: 'Locate recurring fault points causing localized outages.',
  },
  streetlight: {
    title: 'Inspect streetlight circuit and pole wiring',
    objective: 'Restore reliable lighting across affected corridors.',
  },
  waste: {
    title: 'Review waste collection routing and frequency',
    objective: 'Address recurring accumulation through operational scheduling adjustments.',
  },
  default: {
    title: 'Conduct targeted field inspection',
    objective: 'Verify whether related reports share a common underlying infrastructure cause.',
  },
}

export const INVESTIGATION_STATUSES = [
  { id: 'suggested', label: 'Suggested', badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300' },
  { id: 'under_review', label: 'Under Review', badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
  { id: 'verified', label: 'Verified', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { id: 'rejected', label: 'Rejected', badgeClass: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
  { id: 'resolved', label: 'Resolved', badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300' },
]

export const INVESTIGATION_STATUS_MAP = Object.fromEntries(
  INVESTIGATION_STATUSES.map((s) => [s.id, s])
)

export const INTELLIGENCE_DISCLAIMER =
  'Relationships and root-cause hypotheses are generated from multi-signal correlations and do not prove causation. All findings require human verification and field investigation.'
