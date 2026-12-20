export function generateLocalReceiptId(now = new Date()) {
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  const rawToken =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase()
      : Math.random().toString(16).slice(2, 6).toUpperCase()
  return `OFF-${yyyy}${mm}${dd}-${rawToken}`
}

export function generateDraftId(now = new Date()) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `draft-${now.getTime()}-${Math.random().toString(16).slice(2)}`
}
