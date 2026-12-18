/**
 * Builds the declarativeNetRequest rules that replace the blocking webRequest
 * redirect this extension used in Manifest V2.
 *
 * The redirect target uses `\0` (the whole matched URL) as the value of the
 * `url` parameter. DNR cannot percent-encode captured groups, so the URL is
 * forwarded verbatim and the compression service must read it raw (see
 * proxy-patch/params.js).
 */

const REDIRECT_RULE_ID = 1
const CSP_RULE_ID = 2
const ALLOW_PROXY_RULE_ID = 3
const BYPASS_RULE_ID = 4
const ALLOW_RULE_ID_START = 10

export const ANY_URL = '^https?://.*$'

// Local pages can't be reached by the proxy and shouldn't leak intranet hosts.
// Kept to RE2-compatible syntax (no lookarounds or backreferences) because DNR
// uses it as a regexFilter.
export const PRIVATE_NETWORK_URL =
  '^https?://(?:' +
  'localhost' +
  '|127\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}' +
  '|10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}' +
  '|192\\.168\\.\\d{1,3}\\.\\d{1,3}' +
  '|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}' +
  '|169\\.254\\.\\d{1,3}\\.\\d{1,3}' +
  '|100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7])\\.\\d{1,3}\\.\\d{1,3}' +
  '|\\[::1\\]' +
  '|\\[f[cd][0-9a-f]{2}:[0-9a-f:]+\\]' +
  '|\\[fe[89ab][0-9a-f]:[0-9a-f:]+\\]' +
  '|[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:local|lan|internal|intranet|localhost|home\\.arpa)' +
  '|[a-z0-9-]+' +
  ')(?::\\d+)?(?:/|$)'

/**
 * Ported 1:1 from background/shouldCompress.js. Tracking pixels are tiny and
 * pointless to compress, so requests matching these are allowed through.
 */
export const TRACKING_PATTERNS = [
  'pagead',
  '(pixel|cleardot)\\.*(gif|jpg|jpeg)',
  'google\\.[a-z.]+/(ads|generate_204|.*/log204)+',
  'google-analytics\\.[a-z.]+/(r|collect)+',
  'youtube\\.[a-z.]+/(api|ptracking|player_204|live_204)+',
  'doubleclick\\.[a-z.]+/(pcs|pixel|r)+',
  'googlesyndication\\.[a-z.]+/ddm',
  'pixel\\.facebook\\.[a-z.]+',
  'facebook\\.[a-z.]+/(impression\\.php|tr)+',
  'ad\\.bitmedia\\.io',
  'yahoo\\.[a-z.]+/pixel',
  'criteo\\.net/img',
  'ad\\.doubleclick\\.net'
]

// Formats the proxy can't improve on, and favicons which are already tiny.
export const NOT_COMPRESSIBLE = '\\.(ico|svg)(\\?|$)|favicon'

/**
 * Chromium tags every image request `image`. Firefox tags responsive images
 * (srcset, <picture>) `imageset`, a type Chromium rejects, so the caller passes
 * ['image', 'imageset'] on Firefox.
 */
export const IMAGE_TYPES = ['image']

export default function buildDynamicRules(state, imageTypes = IMAGE_TYPES) {
  const rules = []
  const proxyUrl = (state.proxyUrl || '').trim()

  if (isProxying(state, proxyUrl)) {
    rules.push(redirectRule(state, proxyUrl, imageTypes))
    rules.push(allowProxyRule(proxyUrl, imageTypes))
    rules.push(bypassRule(imageTypes))

    const allowPatterns = [PRIVATE_NETWORK_URL, NOT_COMPRESSIBLE, ...TRACKING_PATTERNS]
    allowPatterns.forEach((pattern, index) => {
      rules.push({
        id: ALLOW_RULE_ID_START + index,
        priority: 2,
        action: { type: 'allow' },
        condition: { regexFilter: pattern, resourceTypes: imageTypes }
      })
    })

    if (state.relaxCsp !== false) {
      rules.push(cspRule(validHosts(state.disabledHosts)))
    }
  }

  return rules
}

/**
 * Same guards as the old shouldCompress(): enabled, a proxy configured, and
 * not the shut down public service.
 */
export function isProxying(state, proxyUrl = (state.proxyUrl || '').trim()) {
  if (state.enabled === false) return false
  if (!proxyUrl) return false
  if (/compressor\.bandwidth-hero\.com/i.test(proxyUrl)) return false
  return hostOf(proxyUrl) !== null
}

function redirectRule(state, proxyUrl, imageTypes) {
  const separator = proxyUrl.indexOf('?') === -1 ? '?' : '&'
  const parameters = [
    `jpeg=${state.isWebpSupported === false ? 1 : 0}`,
    `bw=${state.convertBw === false ? 0 : 1}`,
    `l=${parseInt(state.compressionLevel, 10) || 40}`,
    'url=\\0'
  ].join('&')

  const condition = { regexFilter: ANY_URL, resourceTypes: imageTypes }
  const disabledHosts = validHosts(state.disabledHosts)
  if (disabledHosts.length > 0) {
    condition.excludedInitiatorDomains = disabledHosts
    condition.excludedRequestDomains = disabledHosts
  }

  return {
    id: REDIRECT_RULE_ID,
    priority: 1,
    action: {
      type: 'redirect',
      redirect: { regexSubstitution: `${proxyUrl}${separator}${parameters}` }
    },
    condition
  }
}

/**
 * The proxy's own URL must never be redirected again or the browser would loop
 * between the proxy and itself.
 */
function allowProxyRule(proxyUrl, imageTypes) {
  return {
    id: ALLOW_PROXY_RULE_ID,
    priority: 3,
    action: { type: 'allow' },
    condition: {
      regexFilter: '^' + escapeRegExp(proxyUrl),
      resourceTypes: imageTypes
    }
  }
}

/**
 * When the proxy can't fetch or compress an image it redirects back to the
 * original with `bh-bypass=1` appended (see proxy-patch/redirect.js). Those
 * requests must load directly, or the browser loops between the two.
 */
export const BYPASS_URL = '[?&]bh-bypass=1(&|#|$)'

function bypassRule(imageTypes) {
  return {
    id: BYPASS_RULE_ID,
    priority: 3,
    action: { type: 'allow' },
    condition: { regexFilter: BYPASS_URL, resourceTypes: imageTypes }
  }
}

/**
 * Manifest V3 can't rewrite a CSP header in place, only remove it. Images from
 * the proxy are blocked by directives like `img-src 'self'`, so the header is
 * dropped on documents, but only while images are actually being compressed
 * and never on disabled sites. Opt out from the popup.
 */
export function cspRule(disabledHosts = []) {
  const condition = { regexFilter: ANY_URL, resourceTypes: ['main_frame', 'sub_frame'] }
  if (disabledHosts.length > 0) condition.excludedRequestDomains = disabledHosts

  return {
    id: CSP_RULE_ID,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      responseHeaders: [
        { header: 'content-security-policy', operation: 'remove' },
        { header: 'content-security-policy-report-only', operation: 'remove' }
      ]
    },
    condition
  }
}

function validHosts(hosts) {
  if (!Array.isArray(hosts)) return []
  return hosts
    .map(host => (host || '').trim().toLowerCase())
    .filter(host => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host))
}

function hostOf(url) {
  try {
    return new URL(url).hostname
  } catch (e) {
    return null
  }
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
