import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => key,
  }),
}))

vi.mock('@/data/faqs', () => ({
  SUPPORT_EMAIL: 'support@civicconnect.example',
  faqs: [
    {
      id: 'faq-1',
      questionKey: 'faqQuestionOne',
      answerKey: 'faqAnswerOne',
    },
    {
      id: 'faq-2',
      questionKey: 'faqQuestionTwo',
      answerKey: 'faqAnswerTwo',
    },
  ],
}))

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }) => <>{children}</>,
  motion: {
    div: ({
      children,
      initial: _initial,
      animate: _animate,
      exit: _exit,
      transition: _transition,
      ...props
    }) => <div {...props}>{children}</div>,
  },
}))

import { HelpPage } from './HelpPage'

describe('HelpPage', () => {
  afterEach(() => {
    cleanup()
  })

  describe('Page rendering and heading hierarchy', () => {
    it('renders the semantic h1 heading, description, and FAQ section', () => {
      render(<HelpPage />)

      const heading = screen.getByRole('heading', { level: 1, name: 'helpSupport' })
      expect(heading).toBeTruthy()
      expect(screen.getByText('helpPageDescription')).toBeTruthy()
      expect(screen.getByText('frequentlyAskedQuestions')).toBeTruthy()
    })
  })

  describe('FAQ expand/collapse interactions and accessibility', () => {
    it('renders FAQ buttons with aria-expanded="false" initially and toggles on click', () => {
      render(<HelpPage />)

      const firstFaqButton = screen.getByRole('button', { name: 'faqQuestionOne' })
      const secondFaqButton = screen.getByRole('button', { name: 'faqQuestionTwo' })

      expect(firstFaqButton.getAttribute('aria-expanded')).toBe('false')
      expect(secondFaqButton.getAttribute('aria-expanded')).toBe('false')
      expect(screen.queryByText('faqAnswerOne')).toBeNull()

      fireEvent.click(firstFaqButton)
      expect(firstFaqButton.getAttribute('aria-expanded')).toBe('true')
      expect(secondFaqButton.getAttribute('aria-expanded')).toBe('false')
      expect(screen.getByText('faqAnswerOne')).toBeTruthy()

      fireEvent.click(firstFaqButton)
      expect(firstFaqButton.getAttribute('aria-expanded')).toBe('false')
      expect(screen.queryByText('faqAnswerOne')).toBeNull()
    })

    it('closes the previously open FAQ when another FAQ item is opened', () => {
      render(<HelpPage />)

      const firstFaqButton = screen.getByRole('button', { name: 'faqQuestionOne' })
      const secondFaqButton = screen.getByRole('button', { name: 'faqQuestionTwo' })

      fireEvent.click(firstFaqButton)
      expect(firstFaqButton.getAttribute('aria-expanded')).toBe('true')
      expect(screen.getByText('faqAnswerOne')).toBeTruthy()

      fireEvent.click(secondFaqButton)
      expect(firstFaqButton.getAttribute('aria-expanded')).toBe('false')
      expect(secondFaqButton.getAttribute('aria-expanded')).toBe('true')
      expect(screen.queryByText('faqAnswerOne')).toBeNull()
      expect(screen.getByText('faqAnswerTwo')).toBeTruthy()
    })

    it('filters FAQs by search input and shows empty state when no match', () => {
      render(<HelpPage />)

      const searchInput = screen.getByRole('textbox', { name: 'searchQuestions' })
      fireEvent.change(searchInput, { target: { value: 'Two' } })

      expect(screen.queryByRole('button', { name: 'faqQuestionOne' })).toBeNull()
      expect(screen.getByRole('button', { name: 'faqQuestionTwo' })).toBeTruthy()

      fireEvent.change(searchInput, { target: { value: 'nonexistent-query' } })
      expect(screen.getByText('noMatchingQuestions')).toBeTruthy()
    })
  })

  describe('Support contact details and links', () => {
    it('switches to the contact tab and renders accessible mailto support link', () => {
      render(<HelpPage />)

      const faqsTab = screen.getByRole('tab', { name: 'faqs' })
      const contactTab = screen.getByRole('tab', { name: 'contact' })

      expect(faqsTab.getAttribute('aria-selected')).toBe('true')
      expect(contactTab.getAttribute('aria-selected')).toBe('false')

      fireEvent.click(contactTab)

      expect(faqsTab.getAttribute('aria-selected')).toBe('false')
      expect(contactTab.getAttribute('aria-selected')).toBe('true')
      expect(screen.getByText('getInTouch')).toBeTruthy()
      expect(screen.getByText('generalEnquiries')).toBeTruthy()

      const emailLink = screen.getByRole('link', {
        name: 'support@civicconnect.example',
      })
      expect(emailLink).toBeTruthy()
      expect(emailLink.getAttribute('href')).toBe('mailto:support@civicconnect.example')
    })
  })
})
