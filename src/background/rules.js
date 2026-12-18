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
// Host-specific allow rules start at a higher ID to avoid conflicts
const HOST_ALLOW_RULE_ID_START = 1000

// Maximum number of regex-based allow rules (DNR dynamic regex rule limit is ~1000)
// Reserve headroom: 500 for regex host allow rules + other rules
const MAX_REGEX_ALLOW_RULES = 400


export const ANY_URL = '^https?://.*$'

// Local pages can't be reached by the proxy and shouldn't leak intranet hosts.
// Kept to RE2-compatible syntax (no lookarounds or backreferences) because DNR
// uses it as a regexFilter.
// Chromium rejects the whole DNR rule set if one regexFilter exceeds RE2's
// 2 KB memory limit, so the private-network skip list is split into small
// patterns, one allow rule each. PRIVATE_NETWORK_URL joins them for JS use.
const PORT_AND_PATH = '(?::\\d+)?(?:/|$)'
const OCTET = '\\d{1,3}'
export const PRIVATE_NETWORK_PATTERNS = [
  `^https?://(?:localhost|127\\.${OCTET}\\.${OCTET}\\.${OCTET}|10\\.${OCTET}\\.${OCTET}\\.${OCTET})${PORT_AND_PATH}`,
  `^https?://(?:192\\.168|169\\.254|172\\.(?:1[6-9]|2\\d|3[01]))\\.${OCTET}\\.${OCTET}${PORT_AND_PATH}`,
  `^https?://100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7])\\.${OCTET}\\.${OCTET}${PORT_AND_PATH}`,
  `^https?://\\[(?:::1|f[cd][0-9a-f]{2}:[0-9a-f:]+|fe[89ab][0-9a-f]:[0-9a-f:]+)\\]${PORT_AND_PATH}`,
  `^https?://[^/:?#]+\\.(?:local|lan|internal|intranet|localhost|home\\.arpa)${PORT_AND_PATH}`,
  `^https?://[a-z0-9-]+${PORT_AND_PATH}`
]
export const PRIVATE_NETWORK_URL = PRIVATE_NETWORK_PATTERNS.map(p => `(?:${p})`).join('|')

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
    const { domainRules, hostRules } = splitSiteRules(state.siteRules)
    // Legacy `disabledHosts` is migrated to siteRules on update and no longer read.
    const allExcludedDomains = domainRules

    rules.push(redirectRule(state, proxyUrl, imageTypes, allExcludedDomains))
    rules.push(allowProxyRule(proxyUrl, imageTypes))
    rules.push(bypassRule(imageTypes))

    const allowPatterns = [...PRIVATE_NETWORK_PATTERNS, NOT_COMPRESSIBLE, ...TRACKING_PATTERNS]
    allowPatterns.forEach((pattern, index) => {
      rules.push({
        id: ALLOW_RULE_ID_START + index,
        priority: 2,
        action: { type: 'allow' },
        condition: { regexFilter: pattern, resourceTypes: imageTypes }
      })
    })

    // Add regex-based allow rules for host-specific exclusions
    // DNR domain conditions match subdomains, so we can't exclude just a host
    // without its subdomains. Use regex rules to allow images from that exact host.
    const hostAllowRules = buildHostAllowRules(hostRules, imageTypes, HOST_ALLOW_RULE_ID_START, MAX_REGEX_ALLOW_RULES)
    rules.push(...hostAllowRules)

    if (state.relaxCsp !== false) {
      // CSP removal is excluded for all disabled hosts (both old and new)
      rules.push(cspRule([...allExcludedDomains, ...hostRules]))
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

/**
 * Splits siteRules into domain and host rules, returning lowercase values.
 * @param {Array} siteRules - Array of {value, scope, added} objects
 * @returns {{domainRules: string[], hostRules: string[]}} Separated and normalized rule values
 */
function splitSiteRules(siteRules) {
  const domainRules = []
  const hostRules = []

  if (!siteRules || !Array.isArray(siteRules)) {
    return { domainRules, hostRules }
  }

  for (const rule of siteRules) {
    if (!rule || !rule.value || !rule.scope) continue
    const value = rule.value.toLowerCase()
    // Validate hostname format
    if (/^[a-z0-9\-]+(\.[a-z0-9\-]+)*$/.test(value)) {
      if (rule.scope === 'domain') {
        domainRules.push(value)
      } else if (rule.scope === 'host') {
        hostRules.push(value)
      }
    }
  }

  return { domainRules, hostRules }
}

/**
 * Builds regex-based allow rules for host-specific exclusions.
 * DNR cannot exclude a single host without its subdomains using domain conditions,
 * so we use regex rules to allow images FROM that specific host.
 * Also adds initiatorDomains-based allow rules for images ON pages of that host.
 * 
 * @param {string[]} hostRules - Array of hostname values with scope='host'
 * @param {string[]} imageTypes - Resource types for image rules
 * @param {number} startId - Starting rule ID
 * @param {number} maxRules - Maximum number of regex rules to generate
 * @returns {Array} Array of allow rules for host-specific exclusions
 */
function buildHostAllowRules(hostRules, imageTypes, startId, maxRules) {
  const rules = []
  
  if (!hostRules || !Array.isArray(hostRules) || hostRules.length === 0) {
    return rules
  }

  // Limit the number of regex rules to stay within DNR limits
  const limitedHosts = hostRules.slice(0, maxRules)

  for (let i = 0; i < limitedHosts.length; i++) {
    const host = limitedHosts[i]
    
    // Rule 1: Allow images FROM this exact host (request domain matches exactly)
    // Regex matches: ^https?://<host>(:\d+)?(/|$)
    // This allows direct requests to images on this host
    const requestRegex = `^https?://${escapeRegExp(host)}(:\\d+)?(/|$)`
    
    rules.push({
      id: startId + i * 2,
      priority: 2,
      action: { type: 'allow' },
      condition: {
        regexFilter: requestRegex,
        resourceTypes: imageTypes
      }
    })

    // Rule 2: Allow images ON pages from this host (initiator domain)
    // DNR initiatorDomains also covers subdomains, which is a limitation.
    // We document this: if you add a host rule for 'sub.example.com',
    // it will also apply to pages on 'www.sub.example.com'.
    rules.push({
      id: startId + i * 2 + 1,
      priority: 2,
      action: { type: 'allow' },
      condition: {
        initiatorDomains: [host],
        resourceTypes: imageTypes
      }
    })
  }

  return rules
}

function redirectRule(state, proxyUrl, imageTypes, excludedDomains = []) {
  const separator = proxyUrl.indexOf('?') === -1 ? '?' : '&'
  const parameters = [
    `jpeg=${state.isWebpSupported === false ? 1 : 0}`,
    `bw=${state.convertBw === false ? 0 : 1}`,
    `l=${parseInt(state.compressionLevel, 10) || 40}`,
    'url=\\0'
  ].join('&')

  const condition = { regexFilter: ANY_URL, resourceTypes: imageTypes }
  if (excludedDomains.length > 0) {
    condition.excludedInitiatorDomains = excludedDomains
    condition.excludedRequestDomains = excludedDomains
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
