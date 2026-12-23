import { describe, expect, it } from 'vitest'
import { recommendDepartment } from './departmentRouting'

describe('recommendDepartment', () => {
  it('routes supported complaint categories', () => {
    expect(recommendDepartment('Potholes & Road Damage')).toBe('Roads')
    expect(recommendDepartment('Streetlight Issues')).toBe('Electricity')
    expect(recommendDepartment('Water Leakage')).toBe('Water')
    expect(recommendDepartment('Garbage & Sanitation')).toBe('Sanitation')
    expect(recommendDepartment('Noise Pollution')).toBe('Public Safety')
    expect(recommendDepartment('Illegal Construction')).toBe('Public Safety')
    expect(recommendDepartment('Traffic Issues')).toBe('Public Safety')
  })

  it('uses description keywords when category is unrecognized', () => {
    expect(recommendDepartment('Other', 'There is a large pothole')).toBe('Roads')
    expect(recommendDepartment('Other', 'The streetlight is not working')).toBe('Electricity')
    expect(recommendDepartment('Other', 'Garbage is overflowing')).toBe('Sanitation')
  })

  it('returns unassigned when category and description conflict', () => {
    expect(
      recommendDepartment('Water Leakage', 'There is a large pothole')
    ).toBe('')
  })

  it('returns unassigned when description matches multiple departments', () => {
    expect(
      recommendDepartment('Other', 'Garbage is dumped beside a broken streetlight')
    ).toBe('')
  })

  it('returns unassigned for unknown or insufficient information', () => {
    expect(recommendDepartment('Other', 'Something is wrong')).toBe('')
    expect(recommendDepartment('', '')).toBe('')
  })
})
