export const HANDOVER_STATUSES = Object.freeze({
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
  REASSIGNED: 'reassigned',
})

export function validateHandoverInput(input = {}) {
  if (!input.outgoingOfficerId) {
    return { valid: false, error: 'Outgoing officer is required.' }
  }
  if (!input.receivingOfficerId) {
    return { valid: false, error: 'Receiving officer is required.' }
  }
  if (input.outgoingOfficerId === input.receivingOfficerId) {
    return { valid: false, error: 'Receiving officer must differ from outgoing officer.' }
  }
  if (!Array.isArray(input.workOrderIds) || input.workOrderIds.length === 0) {
    return { valid: false, error: 'At least one work order must be selected for handover.' }
  }
  if (!input.progressSummary || !String(input.progressSummary).trim()) {
    return { valid: false, error: 'A progress summary is required.' }
  }
  return { valid: true }
}

export function canTransitionHandover(currentStatus, nextStatus) {
  if (currentStatus !== HANDOVER_STATUSES.PENDING) return false
  return [
    HANDOVER_STATUSES.ACCEPTED,
    HANDOVER_STATUSES.REJECTED,
    HANDOVER_STATUSES.REASSIGNED,
  ].includes(nextStatus)
}

export function buildHandoverRecord(input, nowIso = new Date().toISOString()) {
  return {
    outgoingOfficerId: input.outgoingOfficerId,
    outgoingOfficerName: input.outgoingOfficerName || '',
    receivingOfficerId: input.receivingOfficerId,
    receivingOfficerName: input.receivingOfficerName || '',
    workOrderIds: [...new Set(input.workOrderIds)],
    progressSummary: String(input.progressSummary || '').trim(),
    pendingResponsibilities: String(input.pendingResponsibilities || '').trim(),
    fieldObservations: String(input.fieldObservations || '').trim(),
    pendingApprovals: String(input.pendingApprovals || '').trim(),
    operationalInstructions: String(input.operationalInstructions || '').trim(),
    evidenceRefs: Array.isArray(input.evidenceRefs) ? input.evidenceRefs : [],
    status: HANDOVER_STATUSES.PENDING,
    createdAtIso: nowIso,
    version: 1,
  }
}
