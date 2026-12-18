/**
 * Health checking for the configured compression service.
 *
 * The proxy health endpoint (GET on the configured base URL) reports the
 * proxy patch version in the `x-bh-patch` response header. Patch 5 adds the
 * raw-URL parameter handling this extension needs.
 */
export const REQUIRED_PROXY_PATCH = 5

export function proxyBaseUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return ''
  try {
    return new URL(raw).href
  } catch (e) {
    return raw
  }
}

function headerLookup(headers, name) {
  if (!headers) return null
  const target = name.toLowerCase()

  if (typeof headers.get === 'function') {
    return headers.get(target)
  }
  if (Array.isArray(headers)) {
    const entry = headers.find(item => {
      if (!item) return false
      if (Array.isArray(item)) return String(item[0] || '').toLowerCase() === target
      return String(item.name || '').toLowerCase() === target
    })
    if (!entry) return null
    return Array.isArray(entry) ? entry[1] : entry.value
  }
  if (typeof headers === 'object') {
    const key = Object.keys(headers).find(k => k.toLowerCase() === target)
    return key === undefined ? null : headers[key]
  }
  return null
}

export function parsePatchHeader(headers) {
  const raw = headerLookup(headers, 'x-bh-patch')
  if (raw === null || raw === undefined) return null
  const match = String(raw).trim().match(/^(\d+)/)
  if (!match) return null
  const patch = parseInt(match[1], 10)
  return Number.isFinite(patch) ? patch : null
}

export function evaluateProxyPatch(patch) {
  if (typeof patch === 'number' && patch >= REQUIRED_PROXY_PATCH) {
    return { state: 'ok', label: 'OK', patch }
  }
  return { state: 'outdated', label: 'Needs proxy patch 5', patch: patch === undefined ? null : patch }
}

export async function checkProxyStatus(proxyUrl, fetchImpl) {
  const base = proxyBaseUrl(proxyUrl)
  if (!base) {
    return { state: 'unconfigured', label: 'Not configured', patch: null }
  }

  const request =
    typeof fetchImpl === 'function'
      ? fetchImpl
      : typeof fetch === 'function'
      ? fetch
      : null
  if (!request) {
    return { state: 'unreachable', label: 'Unreachable', patch: null }
  }

  try {
    const response = await request(base, {
      method: 'GET',
      cache: 'no-store'
    })
    if (!response) throw new Error('No response')
    const patch = parsePatchHeader(response.headers)
    return evaluateProxyPatch(patch)
  } catch (e) {
    return { state: 'unreachable', label: 'Unreachable', patch: null }
  }
}

export default { REQUIRED_PROXY_PATCH, proxyBaseUrl, parsePatchHeader, evaluateProxyPatch, checkProxyStatus }
