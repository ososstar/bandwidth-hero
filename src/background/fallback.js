/**
 * Fallback handling for images the compression proxy could not serve.
 *
 * When a redirected image fails to load, the content script asks for the
 * original URL to be allowed once via a high-priority session rule. Repeated
 * failures for one original host disable proxying for that host for the rest
 * of the browser session.
 */
import { matchingRule } from '../utils/siteRules'
import {
  isProxying,
  PRIVATE_NETWORK_URL,
  NOT_COMPRESSIBLE,
  TRACKING_PATTERNS,
  BYPASS_URL,
  IMAGE_TYPES
} from './rules'

export const SESSION_RULE_ID_START = 10000
export const MAX_SESSION_RULES = 1000
export const SKIPPED_HOSTS_KEY = 'skippedHosts'
export const TAB_COUNTS_KEY = 'fallbackCounts'

const BADGE_COLOR = '#6b7280'
const PRIVATE_NETWORK_RE = new RegExp(PRIVATE_NETWORK_URL, 'i')
const NOT_COMPRESSIBLE_RE = new RegExp(NOT_COMPRESSIBLE, 'i')
const TRACKING_RES = TRACKING_PATTERNS.map(pattern => new RegExp(pattern, 'i'))
const BYPASS_RE = new RegExp(BYPASS_URL, 'i')

export function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Build the DNR condition fragment matching exactly `url`.
 *
 * DNR urlFilter has no escape syntax for its own special characters (`*`,
 * `^`, `|`) and is limited to printable ASCII, so URLs containing them (or
 * whitespace/non-ASCII) fall back to an anchored RE2 regexFilter.
 */
export function exactUrlFilter(url) {
  const value = typeof url === 'string' ? url : ''
  if (value && !/[|*^\s]/.test(value) && !/[^\x21-\x7e]/.test(value)) {
    return { urlFilter: `|${value}|` }
  }
  return { regexFilter: `^${escapeRegExp(value)}$` }
}

/**
 * Extract the original image URL from a request sent to the proxy. The MV3
 * redirect puts the raw URL after the first `url=` (as the last parameter);
 * older encoded URLs are decoded too.
 */
export function extractOriginalUrl(proxyRequestUrl) {
  if (!proxyRequestUrl || typeof proxyRequestUrl !== 'string') return ''

  let start = -1
  const queryMatch = /[?&]url=/.exec(proxyRequestUrl)
  if (queryMatch) {
    start = queryMatch.index + queryMatch[0].length
  } else {
    const index = proxyRequestUrl.indexOf('url=')
    if (index !== -1) start = index + 'url='.length
  }
  if (start === -1) return ''

  let rest = proxyRequestUrl.slice(start)
  if (/^https?%3a/i.test(rest)) {
    const end = rest.indexOf('&')
    if (end !== -1) rest = rest.slice(0, end)
    try {
      rest = decodeURIComponent(rest)
    } catch (e) {
      return ''
    }
  }
  return rest
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch (e) {
    return null
  }
}

/**
 * Pure version of the request-rule decision: would DNR have redirected this
 * image URL to the proxy in this state?
 */
export function wouldBeProxied(state, url, pageUrl) {
  if (!state || typeof url !== 'string') return false

  const proxyUrl = (state.proxyUrl || '').trim()
  if (!isProxying(state, proxyUrl)) return false
  if (!/^https?:\/\//i.test(url)) return false
  if (BYPASS_RE.test(url)) return false
  if (PRIVATE_NETWORK_RE.test(url)) return false
  if (NOT_COMPRESSIBLE_RE.test(url)) return false
  if (TRACKING_RES.some(re => re.test(url))) return false
  // The proxy's own requests are always allowed by a dynamic rule.
  if (url.indexOf(proxyUrl) === 0) return false

  if (!hostOf(url)) return false
  // Same host/domain matching as the popup and the DNR rules.
  if (matchingRule(url, state.siteRules)) return false
  if (pageUrl && matchingRule(pageUrl, state.siteRules)) return false

  return true
}

export function exactAllowRule(id, url, imageTypes = IMAGE_TYPES) {
  return {
    id,
    priority: 3,
    action: { type: 'allow' },
    condition: {
      ...exactUrlFilter(url),
      resourceTypes: Array.isArray(imageTypes) ? imageTypes : IMAGE_TYPES
    }
  }
}

export function hostAllowRule(id, host, imageTypes = IMAGE_TYPES) {
  return {
    id,
    priority: 3,
    action: { type: 'allow' },
    condition: {
      requestDomains: [host.toLowerCase()],
      resourceTypes: Array.isArray(imageTypes) ? imageTypes : IMAGE_TYPES
    }
  }
}

export function tabPauseRule(id, tabId, imageTypes = IMAGE_TYPES) {
  return {
    id,
    priority: 3,
    action: { type: 'allow' },
    condition: {
      tabIds: [tabId],
      resourceTypes: Array.isArray(imageTypes) ? imageTypes : IMAGE_TYPES
    }
  }
}

export function isPauseRule(rule) {
  const condition = rule && rule.condition
  return !!(
    rule &&
    rule.action &&
    rule.action.type === 'allow' &&
    rule.priority === 3 &&
    condition &&
    Array.isArray(condition.tabIds) &&
    condition.tabIds.length === 1 &&
    typeof condition.tabIds[0] === 'number' &&
    !condition.urlFilter &&
    !condition.regexFilter &&
    !condition.requestDomains
  )
}

/**
 * webRequest match-pattern for the configured proxy URL. Browser match
 * patterns do not accept a port number, so the hostname is used and the
 * callback re-checks the port with isProxyRequestUrl.
 */
export function proxyUrlPattern(proxyUrl) {
  const value = (proxyUrl || '').trim()
  if (!value) return ''
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    const path = (parsed.pathname || '/') + (parsed.search || '')
    return `${parsed.protocol}//${parsed.hostname}${path}*`
  } catch (e) {
    return ''
  }
}

/**
 * Verify that a request URL belongs to the configured proxy (including port,
 * which the webRequest match pattern cannot express).
 */
export function isProxyRequestUrl(requestUrl, proxyUrl) {
  if (!requestUrl || !proxyUrl) return false
  try {
    const request = new URL(requestUrl)
    const proxy = new URL(proxyUrl)
    if (request.protocol !== proxy.protocol) return false
    if (request.hostname.toLowerCase() !== proxy.hostname.toLowerCase()) return false
    if (request.port !== proxy.port) return false
    const base = proxy.pathname + proxy.search
    const actual = request.pathname + request.search
    if (proxy.search) return actual.indexOf(base) === 0
    if (base.charAt(base.length - 1) === '/') return actual.indexOf(base) === 0
    return (
      actual.indexOf(base + '?') === 0 ||
      actual.indexOf(base + '&') === 0 ||
      actual.indexOf(base + '/') === 0 ||
      actual === base
    )
  } catch (e) {
    return requestUrl.indexOf(proxyUrl) === 0
  }
}

export function headerValue(headers, name) {
  if (!Array.isArray(headers)) return ''
  const target = name.toLowerCase()
  const header = headers.find(item => item && String(item.name || '').toLowerCase() === target)
  return header && header.value ? String(header.value) : ''
}

/**
 * Classify a completed proxy response. 302s are the proxy's existing
 * bh-bypass fallback and are not failures. `immediate` means skip the whole
 * original host after this single failure.
 */
export function evaluateProxyResponse(details) {
  const statusCode = details && details.statusCode
  const contentType = headerValue(details && details.responseHeaders, 'content-type')

  if (statusCode === 400) {
    return { failure: true, immediate: true, reason: 'status-400' }
  }
  if (typeof statusCode === 'number' && statusCode >= 400) {
    return { failure: true, immediate: false, reason: `status-${statusCode}` }
  }
  if (
    typeof statusCode === 'number' &&
    statusCode >= 200 &&
    statusCode < 300 &&
    !/^image\//i.test(contentType)
  ) {
    return { failure: true, immediate: false, reason: 'not-image' }
  }
  return { failure: false, immediate: false, reason: null }
}

export function evaluateProxyError(details) {
  return {
    failure: true,
    immediate: false,
    reason: (details && details.error) || 'network-error'
  }
}

export function createFallbackManager({
  chrome,
  getState,
  onFallback,
  imageTypes = IMAGE_TYPES
}) {
  let queue = Promise.resolve()
  let tabCounts = null
  let skippedHosts = null
  const hostFailures = new Map()

  function serialize(task) {
    queue = queue.then(task, task)
    return queue
  }

  function hasSessionStorage() {
    return !!(
      chrome &&
      chrome.storage &&
      chrome.storage.session &&
      typeof chrome.storage.session.get === 'function' &&
      typeof chrome.storage.session.set === 'function'
    )
  }

  async function loadTabCounts() {
    if (tabCounts !== null) return tabCounts
    if (hasSessionStorage()) {
      try {
        const stored = await chrome.storage.session.get(TAB_COUNTS_KEY)
        tabCounts =
          stored && stored[TAB_COUNTS_KEY] && typeof stored[TAB_COUNTS_KEY] === 'object'
            ? stored[TAB_COUNTS_KEY]
            : {}
      } catch (e) {
        tabCounts = {}
      }
    } else {
      tabCounts = {}
    }
    return tabCounts
  }

  async function saveTabCounts() {
    if (!tabCounts || !hasSessionStorage()) return
    try {
      await chrome.storage.session.set({ [TAB_COUNTS_KEY]: tabCounts })
    } catch (e) {}
  }

  async function loadSkippedHosts() {
    if (skippedHosts !== null) return skippedHosts
    if (hasSessionStorage()) {
      try {
        const stored = await chrome.storage.session.get(SKIPPED_HOSTS_KEY)
        skippedHosts =
          stored && Array.isArray(stored[SKIPPED_HOSTS_KEY])
            ? stored[SKIPPED_HOSTS_KEY]
            : []
      } catch (e) {
        skippedHosts = []
      }
    } else {
      skippedHosts = []
    }
    return skippedHosts
  }

  async function saveSkippedHosts() {
    if (!skippedHosts || !hasSessionStorage()) return
    try {
      await chrome.storage.session.set({ [SKIPPED_HOSTS_KEY]: skippedHosts })
    } catch (e) {}
  }

  async function setBadge(tabId, text) {
    if (!chrome.action) return
    try {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR })
    } catch (e) {}
    try {
      await chrome.action.setBadgeText({ tabId, text })
    } catch (e) {}
  }

  async function incrementTab(tabId) {
    const counts = await loadTabCounts()
    const key = String(tabId)
    const count = (Number(counts[key]) || 0) + 1
    counts[key] = count
    await saveTabCounts()
    await setBadge(tabId, String(count))
  }

  async function addSessionRule(buildRule, matchesExisting) {
    const current = (await chrome.declarativeNetRequest.getSessionRules()) || []
    const duplicate = current.find(matchesExisting)
    if (duplicate) return { id: duplicate.id, added: false }

    const sorted = current.slice().sort((a, b) => a.id - b.id)
    const removeRuleIds = []
    const overflow = current.length + 1 - MAX_SESSION_RULES
    if (overflow > 0) {
      sorted.slice(0, overflow).forEach(rule => removeRuleIds.push(rule.id))
    }

    const usedIds = new Set(current.map(rule => rule.id))
    let nextId = SESSION_RULE_ID_START
    if (current.length > 0) {
      const maxId = Math.max(...current.map(rule => rule.id))
      if (maxId >= SESSION_RULE_ID_START) nextId = maxId + 1
    }
    while (usedIds.has(nextId)) nextId++

    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds,
      addRules: [buildRule(nextId)]
    })
    return { id: nextId, added: true }
  }

  async function addExactRule(url) {
    const filter = exactUrlFilter(url)
    const key = filter.urlFilter !== undefined ? 'urlFilter' : 'regexFilter'
    const value = filter[key]
    return addSessionRule(
      id => exactAllowRule(id, url, imageTypes),
      rule =>
        rule.action &&
        rule.action.type === 'allow' &&
        rule.priority === 3 &&
        rule.condition &&
        rule.condition[key] === value
    )
  }

  async function addHostRule(host) {
    return addSessionRule(
      id => hostAllowRule(id, host, imageTypes),
      rule =>
        rule.action &&
        rule.action.type === 'allow' &&
        rule.priority === 3 &&
        rule.condition &&
        Array.isArray(rule.condition.requestDomains) &&
        rule.condition.requestDomains.length === 1 &&
        String(rule.condition.requestDomains[0]).toLowerCase() === host &&
        !rule.condition.urlFilter &&
        !rule.condition.regexFilter
    )
  }

  async function currentPauseRules(tabId) {
    const current = (await chrome.declarativeNetRequest.getSessionRules()) || []
    return current.filter(
      rule => isPauseRule(rule) && rule.condition.tabIds[0] === tabId
    )
  }

  async function removePauseRules(tabId) {
    const rules = await currentPauseRules(tabId)
    if (rules.length === 0) return false
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: rules.map(rule => rule.id)
    })
    return true
  }

  async function handleHostFailure(host, outcome) {
    const skipped = await loadSkippedHosts()
    if (skipped.some(item => item && item.host === host)) return

    const count = (hostFailures.get(host) || 0) + 1
    hostFailures.set(host, count)
    if (!outcome.immediate && count < 2) return

    const reason = outcome.immediate ? outcome.reason || 'status-400' : 'repeated-failures'
    await addHostRule(host)
    skipped.push({ host, reason, at: Date.now() })
    await saveSkippedHosts()
    hostFailures.delete(host)
  }

  async function recordResult(details, evaluate) {
    if (!details || !details.url) return
    const originalUrl = extractOriginalUrl(details.url)
    if (!/^https?:\/\//i.test(originalUrl)) return
    const host = hostOf(originalUrl)
    if (!host) return

    const outcome = evaluate(details)
    if (!outcome.failure) return
    await handleHostFailure(host, outcome)
  }

  function clearAll({ allSessionRules = false } = {}) {
    return serialize(async () => {
      try {
        const current = (await chrome.declarativeNetRequest.getSessionRules()) || []
        const removeRuleIds = current
          .filter(rule => allSessionRules || rule.id >= SESSION_RULE_ID_START)
          .map(rule => rule.id)
        if (removeRuleIds.length > 0) {
          await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds })
        }
      } catch (e) {}

      const tabIds = new Set()
      if (tabCounts) {
        Object.keys(tabCounts).forEach(key => {
          const id = Number(key)
          if (!isNaN(id)) tabIds.add(id)
        })
      }

      hostFailures.clear()
      skippedHosts = []
      tabCounts = {}

      if (hasSessionStorage()) {
        try {
          await chrome.storage.session.set({
            [SKIPPED_HOSTS_KEY]: [],
            [TAB_COUNTS_KEY]: {}
          })
        } catch (e) {}
      }

      try {
        const tabs = (await chrome.tabs.query({})) || []
        tabs.forEach(tab => {
          if (tab && typeof tab.id === 'number') tabIds.add(tab.id)
        })
      } catch (e) {}

      await Promise.all(Array.from(tabIds).map(tabId => setBadge(tabId, '')))
    })
  }

  function resetTab(tabId) {
    if (typeof tabId !== 'number') return Promise.resolve()
    return serialize(async () => {
      const counts = await loadTabCounts()
      const key = String(tabId)
      if (Object.prototype.hasOwnProperty.call(counts, key)) {
        delete counts[key]
        await saveTabCounts()
      }
      await setBadge(tabId, '')
    })
  }

  async function handleMessage(message, sender) {
    const url = message && message.url
    if (typeof url !== 'string' || !url) return { retry: false }

    const state = await getState()
    const pageUrl =
      (sender && (sender.url || (sender.tab && sender.tab.url))) || ''
    if (!wouldBeProxied(state, url, pageUrl)) return { retry: false }

    const tabId =
      sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null

    try {
      return await serialize(async () => {
        await addExactRule(url)
        if (typeof onFallback === 'function') onFallback()
        if (tabId !== null) await incrementTab(tabId)
        return { retry: true }
      })
    } catch (error) {
      console.error('Bandwidth Hero: unable to allow fallback image', error)
      return { retry: false }
    }
  }

  function getTabPaused(tabId) {
    if (typeof tabId !== 'number') return Promise.resolve(false)
    return serialize(async () => {
      try {
        return (await currentPauseRules(tabId)).length > 0
      } catch (e) {
        return false
      }
    })
  }

  function setTabPause(tabId, paused) {
    if (typeof tabId !== 'number') return Promise.resolve(false)
    return serialize(async () => {
      try {
        if (!paused) {
          await removePauseRules(tabId)
          return false
        }
        await addSessionRule(
          id => tabPauseRule(id, tabId, imageTypes),
          rule => isPauseRule(rule) && rule.condition.tabIds[0] === tabId
        )
        return true
      } catch (error) {
        console.error('Bandwidth Hero: unable to update tab pause rule', error)
        try {
          return (await currentPauseRules(tabId)).length > 0
        } catch (e) {
          return false
        }
      }
    })
  }

  function clearTabPause(tabId) {
    if (typeof tabId !== 'number') return Promise.resolve(false)
    return serialize(async () => {
      try {
        return await removePauseRules(tabId)
      } catch (e) {
        return false
      }
    })
  }

  function recordProxyCompleted(details) {
    return serialize(() => recordResult(details, evaluateProxyResponse))
  }

  function recordProxyError(details) {
    return serialize(() => recordResult(details, evaluateProxyError))
  }

  return {
    handleMessage,
    recordProxyCompleted,
    recordProxyError,
    resetTab,
    clearAll,
    getTabPaused,
    setTabPause,
    clearTabPause
  }
}
