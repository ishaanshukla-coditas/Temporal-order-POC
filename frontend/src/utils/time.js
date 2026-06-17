function toUtcDate(isoString) {
  if (!isoString) return null
  // Backend stores naive UTC datetimes (no Z / +00:00 suffix).
  // Appending Z tells JavaScript to treat the value as UTC, not local time.
  const normalized = isoString.endsWith('Z') || isoString.includes('+') ? isoString : isoString + 'Z'
  return new Date(normalized)
}

export function formatDistanceToNow(isoString) {
  const then = toUtcDate(isoString)
  if (!then) return ''
  const diff = Math.floor((Date.now() - then.getTime()) / 1000)
  if (diff < 60) return `${diff}s ago`
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  return `${Math.floor(diff / 3600)}h ago`
}

export function formatTime(isoString) {
  const d = toUtcDate(isoString)
  if (!d) return ''
  return d.toLocaleTimeString()
}
