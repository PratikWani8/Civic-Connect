import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { CONFLICT_STATUS_MAP, RISK_LEVEL_MAP, UTILITY_CATEGORY_MAP } from '@/config/undergroundUtilities'

function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`
  }
  return str
}

export function exportConflictsToCsv(conflicts) {
  const headers = [
    'Conflict ID',
    'Excavation Code',
    'Excavation Name',
    'Utility Code',
    'Utility Name',
    'Utility Category',
    'Department',
    'Verification Status',
    'Risk Level',
    'Status',
    'Distance (m)',
    'Intersects',
    'Detection Reasons',
    'Investigation Notes',
    'Mitigation Actions',
    'Resolution Reason',
  ]

  const rows = conflicts.map((c) => [
    c.id || c.conflictKey || '',
    c.excavationCode || '',
    c.excavationName || '',
    c.utilityCode || '',
    c.utilityName || '',
    UTILITY_CATEGORY_MAP[c.utilityCategory]?.label || c.utilityCategory || '',
    c.department || '',
    c.verificationStatus || '',
    RISK_LEVEL_MAP[c.riskLevel]?.label || c.riskLevel || '',
    CONFLICT_STATUS_MAP[c.status]?.label || c.status || '',
    c.distanceMeters ?? '',
    c.intersects ? 'Yes' : 'No',
    Array.isArray(c.reasons) ? c.reasons.join(' | ') : '',
    c.investigationNotes || '',
    c.mitigationActions || '',
    c.resolutionReason || '',
  ])

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n')

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `utility-conflicts-report-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export function exportConflictsToPdf(conflicts) {
  const doc = new jsPDF({ orientation: 'landscape' })

  doc.setFontSize(16)
  doc.text('Civic-Connect: Underground Utility Conflict Intelligence Report', 14, 16)
  doc.setFontSize(9)
  doc.setTextColor(100)
  doc.text(
    `Generated: ${new Date().toLocaleString()} | Total Conflicts: ${conflicts.length}`,
    14,
    22
  )

  const tableBody = conflicts.map((c) => [
    c.excavationCode || '-',
    c.utilityCode || '-',
    UTILITY_CATEGORY_MAP[c.utilityCategory]?.label || c.utilityCategory || '-',
    RISK_LEVEL_MAP[c.riskLevel]?.label || c.riskLevel || '-',
    CONFLICT_STATUS_MAP[c.status]?.label || c.status || '-',
    c.intersects ? 'Overlap' : c.distanceMeters != null ? `${c.distanceMeters}m` : 'N/A',
    c.mitigationActions || c.resolutionReason || c.investigationNotes || '-',
  ])

  autoTable(doc, {
    startY: 28,
    head: [['Excavation', 'Utility', 'Category', 'Risk', 'Status', 'Proximity', 'Notes / Mitigation']],
    body: tableBody,
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [30, 58, 138] },
  })

  doc.save(`utility-conflicts-report-${new Date().toISOString().slice(0, 10)}.pdf`)
}
