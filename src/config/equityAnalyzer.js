export const EQUITY_TIME_WINDOWS = [
  { id: '30', label: 'Last 30 Days', days: 30 },
  { id: '90', label: 'Last 90 Days', days: 90 },
  { id: '365', label: 'Last 12 Months', days: 365 },
  { id: 'all', label: 'All Time', days: null },
]

export const DEFAULT_EQUITY_WEIGHTS = {
  resolutionRate: 0.30,
  slaCompliance: 0.25,
  backlogRate: 0.20,
  avgResolutionSpeed: 0.15,
  repeatIssueRate: 0.10,
}

export const EQUITY_DIMENSIONS = [
  {
    id: 'resolutionRate',
    label: 'Complaint Resolution Rate',
    higherIsBetter: true,
    description: 'Percentage of received complaints marked resolved within the analysis period.',
  },
  {
    id: 'slaCompliance',
    label: 'SLA Compliance Rate',
    higherIsBetter: true,
    description: 'Percentage of complaints resolved or remaining within SLA thresholds.',
  },
  {
    id: 'backlogRate',
    label: 'Unresolved Backlog Rate',
    higherIsBetter: false,
    description: 'Percentage of complaints still unresolved/pending (lower is better).',
  },
  {
    id: 'avgResolutionSpeed',
    label: 'Average Resolution Time',
    higherIsBetter: false,
    description: 'Mean time to resolve valid timestamped complaints (lower hours is better).',
  },
  {
    id: 'repeatIssueRate',
    label: 'Repeated Issue Rate',
    higherIsBetter: false,
    description: 'Share of complaints linked to recurring categories within the same ward (lower is better).',
  },
]

export const DEFAULT_UNDERSERVED_THRESHOLDS = {
  minComplaintsForFlag: 3,
  minIndicatorsTriggered: 2,
  lowResolutionRatePct: 60,
  lowSlaCompliancePct: 65,
  highBacklogRatePct: 40,
  highAvgResolutionHours: 96,
}

export const EQUITY_DISCLAIMER =
  'This Municipal Service Equity Indicator summarizes documented complaint and SLA performance across wards. It is not an absolute measure of social or economic equity, and low complaint volume is never treated as proof of strong service delivery.'
