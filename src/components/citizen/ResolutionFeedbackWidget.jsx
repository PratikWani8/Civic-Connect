import { useRef, useState } from 'react'
import { Award, CheckCircle2, Clock3, Frown, Meh, Smile } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { FEEDBACK_TAGS, submitResolutionFeedback } from '@/firebase/resolutionFeedback'

const SATISFACTION_OPTIONS = [
  { label: 'Satisfied', rating: 5, Icon: Smile },
  { label: 'Partially Satisfied', rating: 3, Icon: Meh },
  { label: 'Unsatisfied', rating: 1, Icon: Frown },
]

function getSatisfactionLabel(rating) {
  if (rating >= 4) return 'Satisfied'
  if (rating === 3) return 'Partially Satisfied'
  return 'Unsatisfied'
}

function getSubmitErrorMessage(error) {
  if (
    error?.code === 'unavailable' ||
    /offline|network|failed to get document/i.test(error?.message || '')
  ) {
    return 'You appear to be offline. Reconnect and try again. Your choices are still here.'
  }

  if (error?.code === 'permission-denied') {
    return 'Only the citizen who filed this complaint can submit its satisfaction feedback.'
  }

  if (/already been submitted/i.test(error?.message || '')) {
    return 'Feedback has already been submitted for this complaint.'
  }

  return error?.message || 'Could not save your feedback. Please try again.'
}

function SatisfactionStamp({ feedback }) {
  const label = getSatisfactionLabel(feedback.rating)

  return (
    <section
      data-testid="resolution-feedback-stamp"
      role="status"
      aria-label={`Feedback submitted: ${label}`}
      className="relative overflow-hidden rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-4 shadow-sm dark:border-emerald-900/60 dark:from-emerald-950/40 dark:via-gray-900 dark:to-teal-950/30"
    >
      <div className="pointer-events-none absolute -right-4 -top-5 rotate-12 text-emerald-900/5 dark:text-emerald-100/5">
        <Award className="h-24 w-24" aria-hidden="true" />
      </div>
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-emerald-300 bg-white text-emerald-700 shadow-sm dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-300">
              Satisfaction recorded
            </p>
            <p className="mt-0.5 text-base font-bold text-emerald-950 dark:text-emerald-100">
              {label}
            </p>
            <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80">
              Your feedback is locked for this resolved complaint.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-white/80 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Submitted
        </span>
      </div>
      {feedback.tags?.length > 0 && (
        <div className="relative mt-3 flex flex-wrap gap-1.5">
          {feedback.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-emerald-200 bg-white/80 px-2.5 py-1 text-xs font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

export function ResolutionFeedbackWidget({ issueId, title, feedback }) {
  const [open, setOpen] = useState(false)
  const [rating, setRating] = useState(null)
  const [tags, setTags] = useState([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [optimisticFeedback, setOptimisticFeedback] = useState(null)
  const [savedFeedback, setSavedFeedback] = useState(null)
  const [error, setError] = useState('')
  const pending = useRef(false)

  const storedFeedback = feedback?.rating ? feedback : null
  const completedFeedback = storedFeedback || savedFeedback
  const optimisticLabel = optimisticFeedback
    ? getSatisfactionLabel(optimisticFeedback.rating)
    : null

  const handleOpenChange = (nextOpen) => {
    if (pending.current) return
    setOpen(nextOpen)
    if (nextOpen) setError('')
  }

  const toggleTag = (tag) => {
    setTags((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : [...current, tag]
    )
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (pending.current || ![1, 3, 5].includes(rating)) return

    const submission = { rating, tags: [...tags] }
    pending.current = true
    setIsSubmitting(true)
    setError('')
    setOptimisticFeedback(submission)

    try {
      await submitResolutionFeedback(issueId, {
        rating: submission.rating,
        tags: submission.tags,
        comment: '',
        photo: null,
        voice: null,
      })
      setSavedFeedback(submission)
      setOptimisticFeedback(null)
      setOpen(false)
    } catch (failure) {
      setOptimisticFeedback(null)
      setError(getSubmitErrorMessage(failure))
    } finally {
      pending.current = false
      setIsSubmitting(false)
    }
  }

  if (completedFeedback) {
    return <SatisfactionStamp feedback={completedFeedback} />
  }

  return (
    <section
      data-testid="resolution-feedback-widget"
      className="relative overflow-hidden rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-4 shadow-sm dark:border-amber-900/50 dark:from-amber-950/30 dark:via-gray-900 dark:to-orange-950/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm">
            <Award className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-950 dark:text-white">
              Was this issue resolved satisfactorily by the municipal team?
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
              Your response helps the team understand what went well and what still needs attention.
            </p>
          </div>
        </div>
        <Dialog open={open} onOpenChange={handleOpenChange}>
          <DialogTrigger asChild>
            <Button
              type="button"
              className="shrink-0 shadow-sm transition-transform hover:scale-[1.02] active:scale-[0.98]"
            >
              Share feedback
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>How was the resolution?</DialogTitle>
              <DialogDescription>
                {title ? `Tell us how the municipal team handled “${title}”.` : 'Choose the response that best describes your experience.'}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-5">
              <fieldset disabled={isSubmitting} className="space-y-4">
                <legend className="text-sm font-semibold text-foreground">
                  Choose one satisfaction level
                </legend>
                <div
                  role="radiogroup"
                  aria-label="Resolution satisfaction"
                  className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                >
                  {SATISFACTION_OPTIONS.map(({ label, rating: optionRating, Icon }) => {
                    const selected = rating === optionRating
                    return (
                      <label key={label} className="cursor-pointer">
                        <input
                          required
                          type="radio"
                          name="resolution-satisfaction"
                          value={optionRating}
                          checked={selected}
                          onChange={() => setRating(optionRating)}
                          className="peer sr-only"
                        />
                        <span
                          className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center text-sm font-semibold transition-all hover:-translate-y-0.5 hover:shadow-sm peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500 peer-focus-visible:ring-offset-2 ${selected
                            ? 'border-primary-600 bg-primary-50 text-primary-900 shadow-sm ring-1 ring-primary-500 dark:bg-primary-950/40 dark:text-primary-100'
                            : 'border-gray-200 bg-background text-muted-foreground hover:border-primary-300 dark:border-gray-700'
                          }`}
                        >
                          <Icon className="h-7 w-7" aria-hidden="true" />
                          {label}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              <fieldset disabled={isSubmitting} className="space-y-2">
                <legend className="text-sm font-semibold text-foreground">
                  Quick tags (optional)
                </legend>
                <div className="flex flex-wrap gap-2">
                  {FEEDBACK_TAGS.map((tag) => {
                    const selected = tags.includes(tag)
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleTag(tag)}
                        className={`rounded-full border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${selected
                          ? 'border-primary-600 bg-primary-100 text-primary-900 dark:bg-primary-950/50 dark:text-primary-100'
                          : 'border-gray-200 bg-background text-muted-foreground hover:border-primary-300 dark:border-gray-700'
                        }`}
                      >
                        {tag}
                      </button>
                    )
                  })}
                </div>
              </fieldset>

              {optimisticFeedback && (
                <div
                  role="status"
                  data-testid="optimistic-feedback-status"
                  className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                >
                  <Clock3 className="h-4 w-4 animate-pulse" aria-hidden="true" />
                  Recording your {optimisticLabel.toLowerCase()} response…
                </div>
              )}

              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                  {error}
                </p>
              )}

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || ![1, 3, 5].includes(rating)}
                >
                  {isSubmitting ? 'Saving feedback…' : 'Submit feedback'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </section>
  )
}
