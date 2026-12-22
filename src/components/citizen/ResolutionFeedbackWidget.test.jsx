// @vitest-environment jsdom

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import { ResolutionFeedbackWidget } from './ResolutionFeedbackWidget'
import { submitResolutionFeedback } from '@/firebase/resolutionFeedback'

vi.mock('@/firebase/resolutionFeedback', () => ({
  FEEDBACK_TAGS: ['Prompt', 'Clean Work', 'Delayed', 'Incomplete'],
  submitResolutionFeedback: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

describe('ResolutionFeedbackWidget (Issue #162)', () => {
  it('restores focus to the survey trigger on Escape', async () => {
    render(<ResolutionFeedbackWidget issueId="issue-1" title="Road repair" />)
    const trigger = screen.getByRole('button', { name: 'Share feedback' })
    trigger.focus()
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(trigger).toHaveFocus())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('retains the rating and tags after a failed submission and permits retry', async () => {
    submitResolutionFeedback.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce()
    render(<ResolutionFeedbackWidget issueId="issue-1" title="Road repair" />)
    fireEvent.click(screen.getByRole('button', { name: 'Share feedback' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Satisfied' }))
    fireEvent.click(screen.getByRole('button', { name: 'Prompt' }))
    const submit = screen.getByRole('button', { name: 'Submit feedback' })
    fireEvent.click(submit)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Satisfied' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Prompt' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(submit)
    expect(await screen.findByTestId('resolution-feedback-stamp')).toBeInTheDocument()
    expect(submitResolutionFeedback.mock.calls[1]).toEqual(submitResolutionFeedback.mock.calls[0])
  })

  it('opens the survey with the three satisfaction choices and quick tags', async () => {
    render(<ResolutionFeedbackWidget issueId="issue-1" title="Road repair" />)

    expect(
      screen.getByText('Was this issue resolved satisfactorily by the municipal team?')
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Share feedback' }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Resolution satisfaction' })).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByRole('radio', { name: 'Satisfied' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Partially Satisfied' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Unsatisfied' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Prompt' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clean Work' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delayed' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Incomplete' })).toBeInTheDocument()
  })

  it('shows an optimistic pending state, writes the selected rating and tags, then locks the badge', async () => {
    let resolveSubmission
    submitResolutionFeedback.mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveSubmission = resolve
      })
    )

    render(<ResolutionFeedbackWidget issueId="issue-2" title="Pothole repair" />)
    fireEvent.click(screen.getByRole('button', { name: 'Share feedback' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Partially Satisfied' }))
    fireEvent.click(screen.getByRole('button', { name: 'Prompt' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delayed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }))

    expect(await screen.findByTestId('optimistic-feedback-status')).toHaveTextContent(
      'Recording your partially satisfied response'
    )
    expect(submitResolutionFeedback).toHaveBeenCalledWith('issue-2', {
      rating: 3,
      tags: ['Prompt', 'Delayed'],
      comment: '',
      photo: null,
      voice: null,
    })

    fireEvent.submit(screen.getByRole('dialog').querySelector('form'))
    expect(submitResolutionFeedback).toHaveBeenCalledTimes(1)
    await act(async () => resolveSubmission())
    expect(await screen.findByTestId('resolution-feedback-stamp')).toHaveTextContent(
      'Partially Satisfied'
    )
    expect(screen.getByTestId('resolution-feedback-stamp')).toHaveTextContent('Prompt')
    expect(screen.getByTestId('resolution-feedback-stamp')).toHaveTextContent('Delayed')
    expect(screen.queryByRole('button', { name: 'Share feedback' })).not.toBeInTheDocument()
  })

  it('renders a locked stamp for feedback already stored on the complaint', () => {
    render(
      <ResolutionFeedbackWidget
        issueId="issue-3"
        title="Streetlight"
        feedback={{ rating: 5, tags: ['Clean Work'] }}
      />
    )

    expect(screen.getByTestId('resolution-feedback-stamp')).toHaveTextContent('Satisfied')
    expect(screen.getByTestId('resolution-feedback-stamp')).toHaveTextContent('Clean Work')
    expect(screen.queryByRole('button', { name: 'Share feedback' })).not.toBeInTheDocument()
  })

  it.each([
    [
      Object.assign(new Error('You’re offline. Reconnect and try again.'), { code: 'unavailable' }),
      'You appear to be offline. Reconnect and try again.',
    ],
    [
      Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }),
      'Only the citizen who filed this complaint can submit its satisfaction feedback.',
    ],
  ])('restores the selected answers and explains submission failures', async (failure, expectedMessage) => {
    submitResolutionFeedback.mockRejectedValueOnce(failure)

    render(<ResolutionFeedbackWidget issueId="issue-4" title="Drain cleaning" />)
    fireEvent.click(screen.getByRole('button', { name: 'Share feedback' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Unsatisfied' }))
    fireEvent.click(screen.getByRole('button', { name: 'Incomplete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(expectedMessage)
    expect(screen.getByRole('radio', { name: 'Unsatisfied' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Incomplete' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Submit feedback' })).toBeEnabled()
    expect(screen.queryByTestId('resolution-feedback-stamp')).not.toBeInTheDocument()
  })
})
