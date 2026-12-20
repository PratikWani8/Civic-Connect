import { toCsv, downloadCsv, formatDateStamp } from './csv'
import { parseTimestamp } from './sla'
import { getDisplayId } from '@/firebase/complaintId'

export const COMPLAINT_CSV_HEADERS = [
  'Tracking ID',
  'Title',
  'Category',
  'Department',
  'Status',
  'Address',
  'Created Date',
]

// Same wording the admin UI and the PDF report use for a missing department.
const NOT_ASSIGNED = 'Not assigned'

export function formatReportDate(value, language) {
  const ms = parseTimestamp(value)
  if (!Number.isFinite(ms)) return ''

  return new Date(ms).toLocaleDateString(
    language === 'hi' ? 'hi-IN' : 'en-US',
    { month: 'short', day: 'numeric', year: 'numeric' }
  )
}

export function complaintToCsvRow(complaint, language) {
  return [
    getDisplayId(complaint),
    complaint?.title || '',
    complaint?.category || '',
    complaint?.department || NOT_ASSIGNED,
    complaint?.status || '',
    complaint?.address || '',
    formatReportDate(complaint?.createdAt, language),
  ]
}

/** Returns the full CSV text (header + one row per complaint) without downloading it. */
export function buildComplaintsCsv(complaints = [], language) {
  const list = Array.isArray(complaints) ? complaints : []
  return toCsv(COMPLAINT_CSV_HEADERS, list.map((item) => complaintToCsvRow(item, language)))
}

export function buildComplaintsCsvFilename(date = new Date()) {
  const stamp = formatDateStamp(date)
  return stamp ? `civic-reports-${stamp}.csv` : 'civic-reports.csv'
}

// Export only the rows supplied by the filtered reports query.
export function exportComplaintsToCSV(complaints = [], language) {
  if (!Array.isArray(complaints) || complaints.length === 0) return 0
  downloadCsv(buildComplaintsCsvFilename(), buildComplaintsCsv(complaints, language))
  return complaints.length
}
