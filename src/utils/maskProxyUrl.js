/**
 * Masks the secret part of a configured compression service URL in the popup.
 * Scheme, host and port stay visible so the user can recognise the service;
 * credentials, path segments, query and hash are replaced with bullets.
 */
export function maskProxyUrl(value, revealed = false) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return ''
  if (revealed) return raw

  let parsed
  try {
    parsed = new URL(raw)
  } catch (e) {
    return '••••'
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '••••'

  const hasPath = parsed.pathname && parsed.pathname !== '/'
  const hasSecret = parsed.username || parsed.password || hasPath || parsed.search || parsed.hash
  if (!hasSecret) return raw

  const auth = parsed.username || parsed.password ? '••••@' : ''
  const path = parsed.pathname
    .split('/')
    .map(segment => (segment ? '••••' : ''))
    .join('/')
  const query = parsed.search ? '?••••' : ''
  const hash = parsed.hash ? '#••••' : ''

  return `${parsed.protocol}//${auth}${parsed.host}${path}${query}${hash}`
}

export default maskProxyUrl
