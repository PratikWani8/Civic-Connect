import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  collection,
  query,
  onSnapshot,
  orderBy,
  limit,
} from 'firebase/firestore'
import { db } from '@/firebase/services'
import { sortTrendingIssues } from '@/utils/trendingScore'
import {
  createCommentSubscriptionManager,
  postIssueComment,
} from '@/firebase/communityComments'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { DepartmentCrest, CategoryAvatar } from '@/components/common/DepartmentCrest'
import {
  ArrowBigUp,
  MessageSquare,
  Send,
  Filter,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { EmptyState } from '@/components/common/EmptyState'
import { SafeMarkdown } from '@/components/common/SafeMarkdown'
import { sanitizeMarkdown } from '@/utils/sanitize'
import {
  ComplaintTicket,
  ComplaintProgress,
  ElapsedTime,
  ComplaintShareButton,
} from '@/components/common/ComplaintTicket'

export default function CommunityFeed() {
  const { user } = useAuth()
  const { t, language } = useLanguage()
  const navigate = useNavigate()

  const handleShareComplaint = async (issueId) => {
    const url = new URL(
      `/report/${encodeURIComponent(issueId)}`,
      window.location.origin
    ).href

    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ url })
      } else {
        await navigator.clipboard.writeText(url)
        toast.success(t('complaintLinkCopied'))
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        toast.error(t('failedShareComplaint'))
      }
    }
  }

  const [complaints, setComplaints] = useState([])
  const [loading, setLoading] = useState(true)
  const [sortBy, setSortBy] = useState('recent')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [openComments, setOpenComments] = useState({})
  const [commentsData, setCommentsData] = useState({})
  const [newComment, setNewComment] = useState({})
  const [submittingComment, setSubmittingComment] = useState({})
  const [upvoteStates, setUpvoteStates] = useState({})

  // Active real-time listeners for complaint comment drawers
  const commentManagerRef = useRef(null)
  if (!commentManagerRef.current) {
    commentManagerRef.current = createCommentSubscriptionManager(db)
  }

  // Teardown all real-time subscriptions when CommunityFeed unmounts
  useEffect(() => {
    const manager = commentManagerRef.current
    return () => {
      manager.unsubscribeAll()
    }
  }, [])

  // Fetch live community complaints
  useEffect(() => {
    setLoading(true)

    const issuesRef = query(
      collection(db, 'issues'),
      orderBy('createdAt', 'desc'),
      limit(50)
    )

    const unsubscribe = onSnapshot(
      issuesRef,
      (snapshot) => {
        const issues = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }))

        setComplaints(issues)
        setLoading(false)
      },
      (error) => {
        console.error('Error fetching community issues:', error)
        toast.error(t('failedLoadCommunity'))
        setLoading(false)
      }
    )

    return () => unsubscribe()
  }, [t])

  // Hydrate per-user upvote receipts and sharded counts without exposing voter UID arrays
  useEffect(() => {
    if (!complaints.length) return undefined
    let cancelled = false
    Promise.all(
      complaints.slice(0, 20).map(async (issue) => {
        try {
          const state = await getUpvoteState(issue.id, user?.uid, {
            fallbackCount:
              typeof issue.upvotesCount === 'number'
                ? issue.upvotesCount
                : (issue.upvotedBy?.length || 0),
          })
          return [issue.id, state]
        } catch {
          return null
        }
      })
    ).then((entries) => {
      if (cancelled) return
      const next = {}
      for (const entry of entries) {
        if (entry) next[entry[0]] = entry[1]
      }
      if (Object.keys(next).length > 0) {
        setUpvoteStates((prev) => ({ ...next, ...prev }))
      }
    })
    return () => {
      cancelled = true
    }
  }, [complaints, user?.uid])

  // Upvote / Remove Upvote with optimistic UI updates + isolated receipt & sharded counter
  const handleToggleUpvote = async (issueId) => {
    if (!user) {
      toast.error(t('loginToUpvote'))
      return
    }

    const issue = complaints.find((c) => c.id === issueId)
    const currentState = upvoteStates[issueId]
    const prevUpvoters = Array.isArray(issue?.upvoterUids)
      ? issue.upvoterUids
      : (Array.isArray(issue?.upvotedBy) ? issue.upvotedBy : [])
    const wasUpvoted = currentState
      ? Boolean(currentState.upvoted)
      : prevUpvoters.includes(user.uid)
    const baseCount =
      currentState?.upvotesCount ??
      (typeof issue?.upvotesCount === 'number'
        ? issue.upvotesCount
        : prevUpvoters.length)

    const optimisticUpvoted = !wasUpvoted
    const optimisticCount = Math.max(0, baseCount + (optimisticUpvoted ? 1 : -1))

    // Optimistic UI update
    setUpvoteStates((prev) => ({
      ...prev,
      [issueId]: {
        upvoted: optimisticUpvoted,
        upvotesCount: optimisticCount,
      },
    }))

    try {
      const result = await toggleUpvote(issueId, user.uid)
      setUpvoteStates((prev) => ({
        ...prev,
        [issueId]: {
          upvoted: result.upvoted,
          upvotesCount: result.upvotesCount !== undefined
            ? result.upvotesCount
            : Math.max(0, baseCount + result.delta),
        },
      }))
    } catch (err) {
      console.error('Upvote transaction failed:', err)
      // Roll back optimistic state
      setUpvoteStates((prev) => ({
        ...prev,
        [issueId]: {
          upvoted: wasUpvoted,
          upvotesCount: baseCount,
        },
      }))
      toast.error(t('failedUpdateUpvote'))
    }
  }

  // Comments Toggle & Listener
  const toggleComments = (issueId) => {
    const isCurrentlyOpen = !!openComments[issueId]
    const nextState = !isCurrentlyOpen

    if (!nextState) {
      // Drawer collapsed: terminate real-time listener to prevent memory leaks and quota burn
      commentManagerRef.current.unsubscribe(issueId)
    } else {
      // Drawer opened: register real-time listener if not already active
      if (!commentManagerRef.current.has(issueId)) {
        commentManagerRef.current.subscribe(
          issueId,
          (list) => {
            setCommentsData((cd) => ({
              ...cd,
              [issueId]: list,
            }))
          },
          (error) => {
            console.error(`Error listening to comments for issue ${issueId}:`, error)
          }
        )
      }
    }

    setOpenComments((prev) => ({
      ...prev,
      [issueId]: nextState,
    }))
  }

  // Submit Comment
  const handleAddComment = async (issueId) => {
    if (!user) {
      toast.error(t('loginToComment'))
      return
    }

    const text = sanitizeMarkdown((newComment[issueId] || '').trim())

    if (!text) return

    setSubmittingComment((prev) => ({
      ...prev,
      [issueId]: true,
    }))

    try {
      await postIssueComment({
        issueId,
        text,
        authorName: user.name || 'Citizen',
        authorId: user.uid,
        customDb: db,
      })

      setNewComment((prev) => ({
        ...prev,
        [issueId]: '',
      }))
    } catch (err) {
      console.error('Failed to add comment:', err)
      toast.error(t('failedPostComment'))
    } finally {
      setSubmittingComment((prev) => ({
        ...prev,
        [issueId]: false,
      }))
    }
  }

  // Extract categories
  const categories = [
    'all',
    ...new Set(complaints.map((c) => c.category).filter(Boolean)),
  ]

  // Filtering & Sorting
  const categoryFilteredComplaints = complaints.filter((item) => {
    if (categoryFilter === 'all') return true
    return item.category?.toLowerCase() === categoryFilter.toLowerCase()
  })

  const filteredComplaints =
    sortBy === 'trending'
      ? sortTrendingIssues(categoryFilteredComplaints)
      : categoryFilteredComplaints.slice().sort((a, b) => {
          if (sortBy === 'upvoted') {
            const countA = a.upvotesCount || (a.upvotedBy?.length || 0)
            const countB = b.upvotesCount || (b.upvotedBy?.length || 0)
            return countB - countA
          }

          const timeA = a.createdAt?.seconds || 0
          const timeB = b.createdAt?.seconds || 0

          return timeB - timeA
        })

  const translatedStatuses = {
    Pending: 'statusPending',
    'In Progress': 'statusInProgress',
    Resolved: 'statusResolved',
    Rejected: 'statusRejected',
    Reopened: 'statusReopened',
    'Merged - Duplicate': 'statusMerged',
  }

  const translatedPriorities = {
    low: 'priorityLow',
    medium: 'priorityMedium',
    high: 'priorityHigh',
    critical: 'priorityCritical',
  }

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-gray-200 shadow-sm dark:bg-gray-900 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <Filter className="w-5 h-5 text-gray-500 dark:text-gray-400" />

          <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            {t('filters')}:
          </span>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white capitalize dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? t('allCategories') : cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <span className="text-sm font-medium text-gray-600 dark:text-gray-400">
            {t('sortBy')}:
          </span>

          <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1 dark:bg-gray-800 dark:border-gray-700">
            <button
              onClick={() => setSortBy('recent')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
                sortBy === 'recent'
                  ? 'bg-white text-blue-600 shadow-sm dark:bg-gray-700 dark:text-blue-300'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'
              }`}
            >
              {t('recent')}
            </button>

            <button
              onClick={() => setSortBy('upvoted')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
                sortBy === 'upvoted'
                  ? 'bg-white text-blue-600 shadow-sm dark:bg-gray-700 dark:text-blue-300'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'
              }`}
            >
              {t('mostUpvoted')}
            </button>

            <button
              onClick={() => setSortBy('trending')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
                sortBy === 'trending'
                  ? 'bg-white text-blue-600 shadow-sm dark:bg-gray-700 dark:text-blue-300'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'
              }`}
            >
              {t('trending')}
            </button>
          </div>
        </div>
      </div>

      {/* Feed List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 text-gray-500 dark:text-gray-400">
          <Loader2 className="w-8 h-8 animate-spin mb-2" />
          <p className="text-sm">{t('loadingCommunityFeed')}</p>
        </div>
      ) : complaints.length === 0 ? (
        <EmptyState
          variant="community"
          heading={t('noCommunityPosts')}
          description={t('noCommunityPostsDescription')}
          actionLabel={t('createPost')}
          onAction={() => navigate('/report')}
        />
      ) : filteredComplaints.length === 0 ? (
        <EmptyState
          variant="community"
          heading={t('noCommunityPostsFound')}
          description={t('noCommunityPostsFoundDescription')}
          actionLabel={t('showAllCategories')}
          actionVariant="outline"
          onAction={() => setCategoryFilter('all')}
        />
      ) : (
        <div className="space-y-4">
          {filteredComplaints.map((issue) => {
            const upvotedBy = Array.isArray(issue.upvoterUids)
              ? issue.upvoterUids
              : (Array.isArray(issue.upvotedBy) ? issue.upvotedBy : [])
            const stateOverride = upvoteStates[issue.id]

            const hasUpvoted = stateOverride
              ? stateOverride.upvoted
              : user
                ? upvotedBy.includes(user.uid)
                : false

            const upvotesCount =
              stateOverride?.upvotesCount ??
              (typeof issue.upvotesCount === 'number'
                ? issue.upvotesCount
                : upvotedBy.length)

            const isCommentsOpen = !!openComments[issue.id]
            const commentsList = commentsData[issue.id] || []

            const normalizedPriority = String(
              issue.priority || ''
            ).trim().toLowerCase()

            const priorityKey = Object.hasOwn(
              translatedPriorities,
              normalizedPriority
            )
              ? translatedPriorities[normalizedPriority]
              : undefined

            return (
              <ComplaintTicket
                key={issue.id}
                complaint={issue}
                priorityLabel={
                  priorityKey ? t(priorityKey) : undefined
                }
              >
                <div className="p-4 sm:p-5 flex gap-3 sm:gap-4">
                  {/* Upvote Column */}
                  <div className="flex flex-col items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleUpvote(issue.id)}
                      aria-pressed={hasUpvoted}
                      aria-label={`${hasUpvoted ? t('removeUpvote') : t('upvoteIssue')}: ${upvotesCount}`}
                      className={`flex flex-col items-center justify-center w-12 h-14 rounded-lg border transition focus-visible:outline-2 focus-visible:outline-blue-600 ${
                        hasUpvoted
                          ? 'bg-blue-50 border-blue-300 text-blue-600 dark:bg-blue-900/30 dark:border-blue-700 dark:text-blue-400'
                          : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-700'
                      }`}
                      title={hasUpvoted ? t('removeUpvote') : t('upvoteIssue')}
                    >
                      <ArrowBigUp
                        aria-hidden="true"
                        className={`w-6 h-6 ${
                          hasUpvoted
                            ? 'fill-blue-600 dark:fill-blue-400'
                            : ''
                        }`}
                      />
                      <span className="text-xs font-bold">
                        {upvotesCount}
                      </span>
                    </button>
                  </div>

                  {/* Issue Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      {issue.category && (
                        <CategoryAvatar category={issue.category} size="xs" />
                      )}

                      {issue.department && (
                        <DepartmentCrest
                          department={issue.department}
                          category={issue.category}
                          variant="chip"
                          size="xs"
                        />
                      )}

                      {issue.status && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium capitalize dark:bg-gray-800 dark:text-gray-300">
                          {translatedStatuses[issue.status]
                            ? t(translatedStatuses[issue.status])
                            : issue.status}
                        </span>
                      )}

                      <div className="ml-auto">
                        <ElapsedTime
                          createdAt={issue.createdAt}
                          language={language}
                        />
                      </div>
                    </div>

                    <h3 className="text-base font-semibold text-gray-900 mb-1 dark:text-gray-100 break-words">
                      {issue.title || issue.subject || t('civicIssue')}
                    </h3>

                    <SafeMarkdown
                      content={issue.description || t('noDescriptionProvided')}
                      as="div"
                      className="text-sm text-gray-600 mb-3 whitespace-pre-line break-words dark:text-gray-400"
                    />

                    {issue.location && (
                      <p className="text-xs text-gray-500 mb-3 dark:text-gray-400">
                        📍{' '}
                        {typeof issue.location === 'string'
                          ? issue.location
                          : issue.location.address || t('localArea')}
                      </p>
                    )}

                    {['Pending', 'In Progress', 'Resolved'].includes(issue.status) && (
                      <div className="mb-3">
                        <ComplaintProgress
                          status={issue.status}
                          t={t}
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      {/* Comments Toggle */}
                      <button
                        type="button"
                        onClick={() => toggleComments(issue.id)}
                        aria-expanded={isCommentsOpen}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-blue-600 transition focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-400 dark:hover:text-blue-400"
                      >
                        <MessageSquare className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {commentsList.length} {t('comments')}
                        </span>

                        {isCommentsOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <ComplaintShareButton
                        onShare={() => handleShareComplaint(issue.id)}
                        label={t('shareComplaint')}
                      />
                    </div>
                  </div>
                </div>

                {/* Comment Section */}
                {isCommentsOpen && (
                  <div className="border-t border-gray-100 bg-gray-50/70 p-4 space-y-4 dark:border-gray-800 dark:bg-gray-950/50">
                    <div className="space-y-2.5 max-h-60 overflow-y-auto">
                      {commentsList.length === 0 ? (
                        <p className="text-xs text-gray-400 text-center py-2 dark:text-gray-400">
                          {t('noCommentsYet')}
                        </p>
                      ) : (
                        commentsList.map((c) => (
                          <div
                            key={c.id}
                            className="bg-white p-3 rounded-lg border border-gray-200 text-xs space-y-1 dark:bg-gray-900 dark:border-gray-800"
                          >
                            <div className="flex items-center justify-between text-gray-500 dark:text-gray-400">
                              <span className="font-semibold text-gray-800 dark:text-gray-200">
                                {c.authorName || 'Citizen'}
                              </span>

                              <span>
                                {c.createdAt?.toDate
                                  ? c.createdAt.toDate().toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })
                                  : t('justNow')}
                              </span>
                            </div>

                            <SafeMarkdown
                              content={c.text}
                              as="div"
                              className="text-gray-700 dark:text-gray-300"
                            />
                          </div>
                        ))
                      )}
                    </div>

                    {/* Comment Input */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder={t('addCommentPlaceholder')}
                        value={newComment[issue.id] || ''}
                        onChange={(e) =>
                          setNewComment((prev) => ({
                            ...prev,
                            [issue.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddComment(issue.id)
                        }}
                        className="flex-1 text-xs border border-gray-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500"
                      />

                      <button
                        onClick={() => handleAddComment(issue.id)}
                        disabled={
                          submittingComment[issue.id] ||
                          !newComment[issue.id]?.trim()
                        }
                        aria-label={t('postComment')}
                        title={t('postComment')}
                        className="inline-flex items-center gap-1 bg-blue-600 text-white px-3 py-2 rounded-lg text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition"
                      >
                        {submittingComment[issue.id] ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </ComplaintTicket>
            )
          })}
        </div>
      )}
    </div>
  )
}