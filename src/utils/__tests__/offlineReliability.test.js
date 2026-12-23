import { describe, expect, it } from 'vitest'
import { getNormalizedWards } from '@/utils/wardBoundaries'

function countUniquePendingSubmissions(items = []) {
  return new Set(
    (Array.isArray(items) ? items : [])
      .filter((item) => item && !item.isDraft && item.recordType !== 'draft')
      .map((item) => item.localId)
      .filter(Boolean)
  ).size
}

function resolveWardSelection(requestedWardId, wards) {
  const validIds = new Set(wards.map((w) => w.wardId))
  const isInvalid = Boolean(requestedWardId && !validIds.has(requestedWardId))
  const selectedWardId =
    requestedWardId && validIds.has(requestedWardId)
      ? requestedWardId
      : wards[0]?.wardId || 'WARD-01'
  return { selectedWardId, isInvalid }
}

describe('offlineReliability', () => {
  it('deduplicates queued submissions and excludes incomplete drafts from pending counts', () => {
    const items = [
      { localId: 'loc-1', recordType: 'submission' },
      { localId: 'loc-1', recordType: 'submission' },
      { localId: 'draft-1', isDraft: true },
      { localId: 'draft-2', recordType: 'draft' },
      { localId: 'loc-2' },
    ]
    expect(countUniquePendingSubmissions(items)).toBe(2)
  })

  it('validates requested ward parameters against normalized wards', () => {
    const wards = getNormalizedWards()
    const firstWardId = wards[0]?.wardId
    expect(resolveWardSelection(firstWardId, wards)).toEqual({
      selectedWardId: firstWardId,
      isInvalid: false,
    })
    expect(resolveWardSelection('UNKNOWN-999', wards)).toEqual({
      selectedWardId: firstWardId,
      isInvalid: true,
    })
  })
})
