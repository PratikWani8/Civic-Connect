import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { toCsv, downloadCsv, formatDateStamp } from './csv'

export function exportEquityReportCsv(analyzedWards = [], timeWindowLabel = 'Last 90 Days') {
  const headers = [
    'Ward ID',
    'Ward Name',
    'Period',
    'Total Complaints',
    'Resolved',
    'Pending',
    'Overdue',
    'Resolution Rate (%)',
    'SLA Compliance (%)',
    'Avg Resolution (hrs)',
    'Equity Score (0-100)',
    'Status',
    'Explanation',
  ]

  const rows = analyzedWards.map((w) => [
    w.wardId,
    w.wardName,
    timeWindowLabel,
    w.totalComplaints,
    w.resolvedComplaints,
    w.pendingComplaints,
    w.overdueComplaints,
    w.resolutionRate ?? 'N/A',
    w.slaCompliance ?? 'N/A',
    w.avgResolutionHours ?? 'N/A',
    w.scorecard?.score ?? 'Insufficient Data',
    w.underserved?.status || 'insufficient_data',
    w.underserved?.explanation || '',
  ])

  const csv = toCsv([headers, ...rows])
  downloadCsv(`civic-equity-report-${formatDateStamp()}.csv`, csv)
}

export function exportEquityReportPdf(analyzedWards = [], timeWindowLabel = 'Last 90 Days') {
  const doc = new jsPDF({ orientation: 'landscape' })
  doc.setFontSize(16)
  doc.text('Civic-Connect: Ward-Level Service Equity Report', 14, 16)
  doc.setFontSize(9)
  doc.setTextColor(100)
  doc.text(`Analysis Period: ${timeWindowLabel} | Generated: ${new Date().toLocaleString()}`, 14, 22)

  autoTable(doc, {
    startY: 28,
    head: [['Ward', 'Total', 'Resolved %', 'SLA %', 'Backlog %', 'Avg Hrs', 'Score', 'Assessment']],
    body: analyzedWards.map((w) => [
      `${w.wardId} - ${w.wardName}`,
      w.totalComplaints,
      w.resolutionRate != null ? `${w.resolutionRate}%` : 'N/A',
      w.slaCompliance != null ? `${w.slaCompliance}%` : 'N/A',
      w.backlogRate != null ? `${w.backlogRate}%` : 'N/A',
      w.avgResolutionHours != null ? `${w.avgResolutionHours}h` : 'N/A',
      w.scorecard?.score ?? 'N/A',
      w.underserved?.isFlagged ? 'Attention Needed' : w.dataSufficient ? 'Adequate' : 'Insufficient Data',
    ]),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [30, 58, 138] },
  })

  doc.save(`civic-equity-report-${formatDateStamp()}.pdf`)
}
