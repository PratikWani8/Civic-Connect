import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore'
import { auth, db } from './services'

export const DEFAULT_SHARD_COUNT = 10

/**
 * Selects a shard ID in [0, shardCount - 1] for distributed counter writes.
 */
export function selectShardId(shardCount = DEFAULT_SHARD_COUNT, randomFn = Math.random) {
  const safeCount = Math.max(1, Math.floor(Number(shardCount) || DEFAULT_SHARD_COUNT))
  return String(Math.floor(randomFn() * safeCount))
}

/**
 * Sums counter values across shard documents.
 */
export function sumShardCounts(shardDocs = []) {
  let total = 0
  for (const d of shardDocs) {
    const data = typeof d?.data === 'function' ? d.data() : d
    const count = Number(data?.count)
    if (Number.isFinite(count) && count > 0) {
      total += count
    }
  }
  return total
}

/**
 * Aggregates endorsement count from distributed shards, with legacy fallback
 * if no shards exist yet on older complaints.
 */
export async function getEndorsementCount(issueId, options = {}) {
  const firestoreDb = options.customDb || db
  const shardsSnap = await getDocs(
    collection(firestoreDb, 'issues', issueId, 'endorsementShards')
  )
  if (!shardsSnap.empty) {
    return sumShardCounts(shardsSnap.docs)
  }
  return typeof options.fallbackCount === 'number' ? options.fallbackCount : 0
}

/**
 * Checks whether the given user has an isolated endorsement receipt.
 */
export async function hasUserEndorsed(issueId, uid, options = {}) {
  if (!issueId || !uid) return false
  const firestoreDb = options.customDb || db
  const receiptSnap = await getDoc(
    doc(firestoreDb, 'issues', issueId, 'endorsements', uid)
  )
  return receiptSnap.exists()
}

/**
 * Returns both the aggregated endorsement count and whether `uid` endorsed.
 */
export async function getEndorsementState(issueId, uid, options = {}) {
  const [endorsementCount, endorsed] = await Promise.all([
    getEndorsementCount(issueId, options),
    hasUserEndorsed(issueId, uid, options),
  ])
  return { endorsementCount, endorsed }
}

/**
 * Records a 1-per-user endorsement receipt at `/issues/{id}/endorsements/{uid}`
 * and increments a random shard under `/issues/{id}/endorsementShards/{shardId}`.
 */
export async function endorseComplaint(id, uid, options = {}) {
  const firestoreDb = options.customDb || db
  const session = auth.currentUser
  const issueRef = doc(firestoreDb, 'issues', id)
  const receiptRef = doc(firestoreDb, 'issues', id, 'endorsements', uid)
  const shardId = options.shardId ?? selectShardId(options.shardCount)
  const shardRef = doc(firestoreDb, 'issues', id, 'endorsementShards', shardId)

  const txResult = await runTransaction(firestoreDb, async (transaction) => {
    if (!session || session.uid !== uid || auth.currentUser !== session) {
      throw new Error('Your sign-in session changed. Please sign in and try again.')
    }

    const issueSnap = await transaction.get(issueRef)
    if (auth.currentUser !== session) {
      throw new Error('Your sign-in session changed. Please sign in and try again.')
    }
    if (!issueSnap.exists()) {
      throw new Error('This complaint no longer exists.')
    }

    const receiptSnap = await transaction.get(receiptRef)
    const issueData = issueSnap.data() || {}
    const legacyEndorsers = Array.isArray(issueData.endorsedBy) ? issueData.endorsedBy : []
    const baseCount =
      typeof issueData.endorsementCount === 'number' && Number.isFinite(issueData.endorsementCount)
        ? issueData.endorsementCount
        : legacyEndorsers.length

    if (receiptSnap.exists() || legacyEndorsers.includes(uid)) {
      return {
        added: false,
        endorsed: true,
        endorsementCount: baseCount,
      }
    }

    const shardSnap = await transaction.get(shardRef)
    const currentShardCount = shardSnap.exists()
      ? Math.max(0, Number(shardSnap.data()?.count) || 0)
      : 0

    transaction.set(receiptRef, {
      uid,
      createdAt: serverTimestamp(),
    })

    if (shardSnap.exists()) {
      transaction.update(shardRef, {
        count: currentShardCount + 1,
        updatedAt: serverTimestamp(),
      })
    } else {
      transaction.set(shardRef, {
        count: 1,
        updatedAt: serverTimestamp(),
      })
    }

    return {
      added: true,
      endorsed: true,
      shardId,
      fallbackCount: baseCount + 1,
    }
  })

  if (typeof options.skipAggregateRead === 'boolean' && options.skipAggregateRead) {
    return {
      added: txResult.added,
      endorsed: true,
      endorsementCount: txResult.endorsementCount ?? txResult.fallbackCount,
    }
  }

  try {
    const aggregated = await getEndorsementCount(id, {
      customDb: firestoreDb,
      fallbackCount: txResult.endorsementCount ?? txResult.fallbackCount,
    })
    return {
      added: txResult.added,
      endorsed: true,
      endorsementCount: Math.max(aggregated, txResult.added ? 1 : 0),
    }
  } catch {
    return {
      added: txResult.added,
      endorsed: true,
      endorsementCount: txResult.endorsementCount ?? txResult.fallbackCount,
    }
  }
}

/**
 * Toggles a per-user upvote receipt at `/issues/{id}/upvotes/{uid}` and
 * updates a distributed shard under `/issues/{id}/upvoteShards/{shardId}`,
 * while keeping `upvotesCount` and `upvoterUids` on `issues/{issueId}` in sync.
 */
export async function toggleUpvote(issueId, uid, options = {}) {
  if (!issueId) throw new Error('issueId is required')
  if (!uid) throw new Error('uid is required')

  const firestoreDb = options.customDb || db
  const issueRef = doc(firestoreDb, 'issues', issueId)
  const receiptRef = doc(firestoreDb, 'issues', issueId, 'upvotes', uid)
  const shardId = options.shardId ?? selectShardId(options.shardCount)
  const shardRef = doc(firestoreDb, 'issues', issueId, 'upvoteShards', shardId)

  const txResult = await runTransaction(firestoreDb, async (transaction) => {
    const issueSnap = await transaction.get(issueRef)
    if (!issueSnap.exists()) {
      throw new Error('Issue does not exist')
    }

    const issueData = issueSnap.data() || {}
    const existingUpvoters = Array.isArray(issueData.upvoterUids)
      ? issueData.upvoterUids.filter(Boolean)
      : (Array.isArray(issueData.upvotedBy) ? issueData.upvotedBy.filter(Boolean) : [])
    const baseCount =
      typeof issueData.upvotesCount === 'number' && Number.isFinite(issueData.upvotesCount)
        ? Math.max(0, issueData.upvotesCount)
        : existingUpvoters.length

    const receiptSnap = await transaction.get(receiptRef)
    const shardSnap = await transaction.get(shardRef)
    const currentShardCount = shardSnap.exists()
      ? Math.max(0, Number(shardSnap.data()?.count) || 0)
      : 0

    const alreadyUpvoted = receiptSnap.exists() || existingUpvoters.includes(uid)

    if (alreadyUpvoted) {
      if (receiptSnap.exists()) {
        transaction.delete(receiptRef)
      }
      if (shardSnap.exists()) {
        transaction.update(shardRef, {
          count: Math.max(0, currentShardCount - 1),
          updatedAt: serverTimestamp(),
        })
      }
      const nextUpvoters = existingUpvoters.filter((id) => id !== uid)
      const nextCount = Math.max(0, baseCount - 1)
      transaction.update(issueRef, {
        upvotesCount: nextCount,
        upvoterUids: nextUpvoters,
        updatedAt: serverTimestamp(),
      })
      return { upvoted: false, delta: -1, upvotesCount: nextCount, upvoterUids: nextUpvoters }
    }

    transaction.set(receiptRef, {
      uid,
      createdAt: serverTimestamp(),
    })

    if (shardSnap.exists()) {
      transaction.update(shardRef, {
        count: currentShardCount + 1,
        updatedAt: serverTimestamp(),
      })
    } else {
      transaction.set(shardRef, {
        count: 1,
        updatedAt: serverTimestamp(),
      })
    }

    const nextUpvoters = Array.from(new Set([...existingUpvoters, uid]))
    const nextCount = Math.max(baseCount + 1, nextUpvoters.length)
    transaction.update(issueRef, {
      upvotesCount: nextCount,
      upvoterUids: nextUpvoters,
      updatedAt: serverTimestamp(),
    })

    return { upvoted: true, delta: 1, upvotesCount: nextCount, upvoterUids: nextUpvoters }
  })

  return txResult
}

/**
 * Aggregates upvote count from distributed shards and checks user's own receipt.
 */
export async function getUpvoteState(issueId, uid, options = {}) {
  const firestoreDb = options.customDb || db
  const [shardsSnap, receiptSnap] = await Promise.all([
    getDocs(collection(firestoreDb, 'issues', issueId, 'upvoteShards')),
    uid
      ? getDoc(doc(firestoreDb, 'issues', issueId, 'upvotes', uid))
      : Promise.resolve(null),
  ])

  const count = !shardsSnap.empty
    ? sumShardCounts(shardsSnap.docs)
    : (typeof options.fallbackCount === 'number' ? options.fallbackCount : 0)

  return {
    upvotesCount: count,
    upvoted: Boolean(receiptSnap?.exists?.()),
  }
}
