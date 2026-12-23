export const WARD_POLICY = Object.freeze({
  version: '1.0.0',
  weights: Object.freeze({ sla: 0.4, satisfaction: 0.3, resolution: 0.3 }),
  fallbackStars: 4,
  minimumScore: 10,
  resolutionHours: 72,
  resolutionPenalty: 5,
  backlogLimit: 15,
  backlogPenalty: 5,
  grades: Object.freeze([
    {
      min: 85,
      healthGrade: 'A',
      healthColor: '#10b981',
      budgetPriority: 'Baseline - Efficiency Optimization',
      budgetRecommendation: 'Sustain top-tier performance; allocate surplus to civic smart sensors.'
    },
    {
      min: 70,
      healthGrade: 'B',
      healthColor: '#3b82f6',
      budgetPriority: 'Moderate - Preventive Maintenance',
      budgetRecommendation: 'Maintain infrastructure cadence and address localized repair spikes.'
    },
    {
      min: 55,
      healthGrade: 'C',
      healthColor: '#f59e0b',
      budgetPriority: 'High - Infrastructure & SLA Modernization',
      budgetRecommendation: 'Targeted 25% budget boost for backlog reduction and crew re-allocation.'
    },
    {
      min: 0,
      healthGrade: 'D',
      healthColor: '#ef4444',
      budgetPriority: 'Urgent - Critical Capital Infusion',
      budgetRecommendation: 'Emergency municipal budget allocation required for urgent infrastructure remediation.'
    }
  ].map(Object.freeze)),
})

export function validateWardPolicy(policy) {
  const valid = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
  const { weights, grades, version } = policy ?? {}
  const parts = ['sla', 'satisfaction', 'resolution'].map(key => weights?.[key])
  if (typeof version !== 'string' || !version.trim() ||
      !parts.every(n => valid(n, 0, 1)) || Object.keys(weights).length !== 3 ||
      Math.abs(parts.reduce((sum, n) => sum + n, 0) - 1) > 1e-9 ||
      !valid(policy.fallbackStars, 1, 5) ||
      !valid(policy.resolutionHours, 0, Number.MAX_SAFE_INTEGER) ||
      !Number.isSafeInteger(policy.backlogLimit) || policy.backlogLimit < 0 ||
      !['minimumScore', 'resolutionPenalty', 'backlogPenalty'].every(k => valid(policy[k], 0, 100))) {
    throw new Error('Invalid ward scoring policy')
  }
  if (!Array.isArray(grades) || grades.at(-1)?.min !== 0 ||
      new Set(grades.map(g => g?.healthGrade)).size !== grades.length ||
      !grades.every((g, i) => Number.isInteger(g?.min) && valid(g.min, 0, 100) && (!i || g.min < grades[i - 1].min) &&
        ['healthGrade', 'budgetPriority', 'budgetRecommendation'].every(k => typeof g[k] === 'string' && g[k].trim()) &&
        /^#[0-9a-f]{6}$/i.test(g.healthColor))) {
    throw new Error('Invalid ward grade boundaries')
  }
  return policy
}
