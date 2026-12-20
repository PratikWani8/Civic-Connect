import { describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { normalizePhotoFile, normalizeAudioBlob } from '@/utils/evidenceNormalization'
import { generateLocalReceiptId, generateDraftId } from '@/utils/offlineReceipt'
import { compressImage } from '@/utils/imageCompression'
import { PreferenceSwitch } from '@/components/ui/switch'
import { NotificationList } from '@/components/notifications/NotificationList'

describe('evidenceNormalization', () => {
  it('returns null when no photo or audio is present', () => {
    expect(normalizePhotoFile({})).toBeNull()
    expect(normalizeAudioBlob({})).toBeNull()
  })

  it('normalizes photo File and Blob fallback metadata', () => {
    const file = new File(['abc'], 'pothole.jpg', { type: 'image/jpeg' })
    expect(normalizePhotoFile({ photoFile: file })).toBe(file)

    const blob = new Blob(['xyz'], { type: 'image/png' })
    const normalized = normalizePhotoFile({ photoBlob: blob, photoName: 'road.png' })
    expect(normalized).toBeInstanceOf(File)
    expect(normalized.name).toBe('road.png')
    expect(normalized.type).toBe('image/png')
  })

  it('normalizes audio Blob and respects fallback mime type', () => {
    const blob = new Blob(['audio'], { type: 'audio/ogg' })
    expect(normalizeAudioBlob({ audioBlob: blob })).toBe(blob)

    const untyped = new Blob(['audio'])
    const normalized = normalizeAudioBlob({ voiceNote: { blob: untyped }, audioMimeType: 'audio/mp4' })
    expect(normalized).toBeInstanceOf(Blob)
    expect(normalized.type).toBe('audio/mp4')
  })
})

describe('offlineReceipt', () => {
  it('generates formatted local receipt IDs', () => {
    const date = new Date(2026, 11, 20)
    const id = generateLocalReceiptId(date)
    expect(id).toMatch(/^OFF-20261220-[A-F0-9]{4}$/)
  })

  it('generates non-empty draft IDs', () => {
    const id = generateDraftId()
    expect(typeof id).toBe('string')
    expect(id.length).toBeGreaterThan(0)
  })
})

describe('compressImage', () => {
  it('returns null/undefined input unchanged', async () => {
    expect(await compressImage(null)).toBeNull()
    expect(await compressImage(undefined)).toBeUndefined()
  })
})

describe('PreferenceSwitch', () => {
  it('renders an accessible switch and handles toggle and disabled states', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <PreferenceSwitch label="Push alerts" checked={false} onChange={onChange} />
    )
    const toggle = screen.getByRole('switch', { name: 'Push alerts' })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    expect(onChange).toHaveBeenCalledWith(true)

    rerender(<PreferenceSwitch label="Push alerts" checked disabled onChange={onChange} />)
    expect(screen.getByRole('switch', { name: 'Push alerts' })).toBeDisabled()
  })
})

describe('NotificationList', () => {
  const items = [
    {
      id: 'n1',
      title: 'Complaint Updated',
      message: 'Status changed to In Progress',
      issueId: 'CMP-101',
      read: false,
      createdAt: null,
    },
    {
      id: 'n2',
      title: 'System Notice',
      message: 'Scheduled maintenance',
      read: true,
      createdAt: null,
    },
  ]

  it('renders notifications, button interaction, and custom actions', () => {
    const onItemClick = vi.fn()
    render(
      <NotificationList
        notifications={items}
        useButton
        isItemInteractive={(n) => Boolean(n.issueId)}
        onItemClick={onItemClick}
        renderActions={(n) => (n.id === 'n1' ? <span>Acknowledge</span> : null)}
      />
    )
    expect(screen.getByText('Complaint Updated')).toBeInTheDocument()
    expect(screen.getByText('Acknowledge')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Complaint Updated/ }))
    expect(onItemClick).toHaveBeenCalledWith(items[0])
  })
})
