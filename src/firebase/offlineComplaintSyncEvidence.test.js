import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTransactionStore } from './testSupport/transactionStore'
import { ownedEvidencePaths, syncOfflineComplaint } from './offlineComplaintSync'

const runtime = vi.hoisted(() => ({ store: null, auth: { currentUser: null }, deny: false, unreadable: false, preflightReceipt: false, receiptReads: 0 }))
vi.mock('./services', () => ({ db: {}, auth: runtime.auth, ensureAppCheckToken: vi.fn(async () => null) }))
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...parts) => parts.join('/'),
  collection: (_db, name) => name,
  documentId: () => '__name__',
  orderBy: () => [],
  startAt: value => ['startAt', value],
  limit: () => [],
  where: (field, _op, value) => [field, value],
  query: (name, ...filters) => ({ name, filters: Object.fromEntries(filters) }),
  getDocsFromServer: async () => ({ docs: [] }),
  getDocFromServer: async key => {
    if (key.includes('offlineComplaintReceipts') && !runtime.preflightReceipt && runtime.receiptReads++ === 0) {
      return { exists: () => false }
    }
    if (runtime.unreadable && key.startsWith('issues/')) throw new Error('unavailable')
    const data = runtime.store.read(key)
    return { exists: () => data !== undefined, data: () => data }
  },
  runTransaction: async (...args) => {
    if (runtime.deny) throw Object.assign(new Error('denied'), { code: 'permission-denied' })
    return runtime.store.runTransaction(...args)
  },
  increment: n => n,
  Timestamp: { fromDate: date => ({ seconds: Math.floor(date.getTime() / 1000) }) },
  serverTimestamp: () => 'server-time',
}))

const complaint = { localId: 'local-1', userId: 'owner-1', title: 'Lamp', address: 'Market', description: 'Broken', category: 'Lights' }
const issue = 'issues/local-1'
const receipt = 'users/owner-1/offlineComplaintReceipts/local-1'
const session = { uid: 'owner-1' }
const photo = new File(['photo'], 'proof.png', { type: 'image/png' })
const audio = new Blob(['audio'], { type: 'audio/webm' })

function adapters({ failAudio = false, onAudio = null, cleanupResults = null } = {}) {
  const deleteEvidence = vi.fn(async paths => cleanupResults?.shift() ?? paths.map(() => ({ status: 'fulfilled', value: true })))
  return {
    deleteEvidence,
    uploadPhoto: vi.fn(async (_file, id, _storage, attemptId) => ({
      path: `complaint-photos/${id}/attempt-${attemptId}-proof.png`,
      filename: `attempt-${attemptId}-proof.png`, downloadUrl: 'photo-url',
    })),
    uploadAudio: vi.fn(async (_blob, id, _duration, _storage, attemptId) => {
      onAudio?.()
      if (failAudio) throw new Error('audio failed')
      return { path: `complaint-audio/${id}/attempt-${attemptId}-voice.webm`, downloadUrl: 'audio-url', filename: 'voice.webm' }
    }),
  }
}

beforeEach(() => {
  runtime.auth.currentUser = session
  runtime.deny = false
  runtime.unreadable = false
  runtime.preflightReceipt = false
  runtime.receiptReads = 0
  runtime.store = createTransactionStore({
    [receipt]: { createdAt: 'server-time' },
    [issue]: { reportedBy: 'owner-1', photos: [], audioNote: null },
  })
})

describe('offline evidence ownership on receipt replay', () => {
  it('cleans only this attempt’s photo and audio after an existing receipt', async () => {
    const io = adapters()
    await syncOfflineComplaint({ ...complaint, photoFile: photo, audioBlob: audio }, session, io)
    expect(io.deleteEvidence).toHaveBeenCalledTimes(1)
    expect(io.deleteEvidence.mock.calls[0][0]).toEqual([
      expect.stringMatching(/^complaint-photos\/local-1\/attempt-[\w-]+-proof\.png$/),
      expect.stringMatching(/^complaint-audio\/local-1\/attempt-[\w-]+-voice\.webm$/),
    ])
    expect(runtime.store.history).toEqual([])
  })

  it('recovers a previous tab’s upload from the queued attempt manifest', async () => {
    runtime.preflightReceipt = true
    const io = adapters()
    io.listAttemptEvidence = vi.fn(async (_id, attempt) => [
      `complaint-photos/local-1/attempt-${attempt}-orphan.png`,
      `complaint-photos/other/attempt-${attempt}-foreign.png`,
    ])
    await syncOfflineComplaint({ ...complaint, evidenceAttemptIds: ['old-tab'] }, session, io)
    expect(io.uploadPhoto).not.toHaveBeenCalled()
    expect(io.deleteEvidence).toHaveBeenCalledWith([
      'complaint-photos/local-1/attempt-old-tab-orphan.png',
    ])
  })

  it('preserves a winning reference even when an adapter returns the same path', async () => {
    const io = adapters()
    io.uploadPhoto.mockImplementation(async (_file, _id, _storage, attemptId) => {
      const path = `complaint-photos/local-1/attempt-${attemptId}-proof.png`
      runtime.store.write(issue, { reportedBy: 'owner-1', photos: [{ path }] })
      return { path, downloadUrl: 'photo-url' }
    })
    await syncOfflineComplaint({ ...complaint, photoFile: photo }, session, io)
    expect(io.deleteEvidence).not.toHaveBeenCalled()
  })

  it('reconciles a permission-denied losing commit after confirming its receipt', async () => {
    runtime.deny = true
    const io = adapters()
    await syncOfflineComplaint({ ...complaint, photoFile: photo }, session, io)
    expect(io.deleteEvidence).toHaveBeenCalledTimes(1)
  })

  it('leaves uploaded evidence intact when the winner manifest cannot be read', async () => {
    runtime.unreadable = true
    const io = adapters()
    await expect(syncOfflineComplaint({ ...complaint, photoFile: photo }, session, io)).rejects.toThrow('unavailable')
    expect(io.deleteEvidence).not.toHaveBeenCalled()
  })

  it('cleans a partial upload and preserves the original upload error', async () => {
    const io = adapters({ failAudio: true })
    await expect(syncOfflineComplaint({ ...complaint, photoFile: photo, audioBlob: audio }, session, io)).rejects.toThrow('audio failed')
    expect(io.deleteEvidence).toHaveBeenCalledTimes(1)
  })

  it('cleans a partial upload after a session change', async () => {
    const io = adapters({ onAudio: () => { runtime.auth.currentUser = { uid: 'owner-1' } } })
    await expect(syncOfflineComplaint({ ...complaint, photoFile: photo, audioBlob: audio }, session, io)).rejects.toThrow('session changed')
    expect(io.deleteEvidence).toHaveBeenCalledTimes(1)
  })

  it('retries failed cleanup at most three times', async () => {
    const io = adapters({ cleanupResults: [
      [{ status: 'fulfilled', value: false }],
      [{ status: 'rejected', reason: new Error('unavailable') }],
      [{ status: 'fulfilled', value: true }],
    ] })
    await syncOfflineComplaint({ ...complaint, photoFile: photo }, session, io)
    expect(io.deleteEvidence).toHaveBeenCalledTimes(3)
  })

  it('does not delete another complaint or unmarked legacy path', () => {
    expect(ownedEvidencePaths([
      'complaint-photos/local-1/attempt-abc-proof.png',
      'complaint-photos/local-2/attempt-abc-proof.png',
      'complaint-photos/local-1/proof.png',
    ], 'local-1', 'abc')).toEqual(['complaint-photos/local-1/attempt-abc-proof.png'])
  })
})
