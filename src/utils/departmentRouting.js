export const CATEGORY_DEPARTMENT_RULES = {
  'Potholes & Road Damage': 'Roads',
  'Streetlight Issues': 'Electricity',
  'Water Leakage': 'Water',
  'Garbage & Sanitation': 'Sanitation',
  'Noise Pollution': 'Public Safety',
  'Illegal Construction': 'Public Safety',
  'Traffic Issues': 'Public Safety',
}

export const KEYWORD_DEPARTMENT_RULES = {
  Roads: [
    'pothole',
    'road damage',
    'broken road',
    'crack in road',
    'road repair',
    'footpath',
    'sidewalk',
  ],
  Sanitation: [
    'garbage',
    'trash',
    'waste',
    'dumping',
    'drainage',
    'sewage',
    'dirty',
    'overflowing dustbin',
  ],
  Electricity: [
    'streetlight',
    'street light',
    'electricity',
    'power outage',
    'power cut',
    'electric pole',
    'exposed wire',
  ],
  Water: [
    'water leakage',
    'water leak',
    'pipe burst',
    'water supply',
    'no water',
    'contaminated water',
    'drinking water',
  ],
  'Public Safety': [
    'noise',
    'loud music',
    'illegal construction',
    'traffic',
    'accident',
    'unsafe',
    'public disturbance',
  ],
}

export function recommendDepartment(category, description = '') {
  const categoryDepartment = CATEGORY_DEPARTMENT_RULES[category] || null
  const text = String(description).toLowerCase()

  const matchedDepartments = Object.entries(KEYWORD_DEPARTMENT_RULES)
    .filter(([, keywords]) =>
      keywords.some(keyword =>
        text.includes(keyword.toLowerCase())
      )
    )
    .map(([department]) => department)

  const uniqueMatches = [...new Set(matchedDepartments)]

  // Conflicting description keywords require manual review.
  if (uniqueMatches.length > 1) {
    return ''
  }

  // Category and description disagree: do not make an uncertain assignment.
  if (
    categoryDepartment &&
    uniqueMatches.length === 1 &&
    uniqueMatches[0] !== categoryDepartment
  ) {
    return ''
  }

  return categoryDepartment || uniqueMatches[0] || ''
}
