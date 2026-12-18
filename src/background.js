import './update'
import defaultState from './defaults'
import buildDynamicRules, { IMAGE_TYPES, isProxying } from './background/rules'
import {
  createFallbackManager,
  proxyUrlPattern,
  isProxyRequestUrl,
  evaluateProxyResponse
} from './background/fallback'
import getHeaderValue from './background/getHeaderIntValue'
import { hasHostAccess } from './utils/hostAccess'
import { matchingRule } from './utils/siteRules'

const RULE_KEYS = ['enabled', 'proxyUrl', 'convertBw', 'compressionLevel', 'relaxCsp', 'siteRules']
const PUBLIC_PROXY = /compressor\.bandwidth-hero\.com/i
const ICON_ENABLED = 'assets/icon-128.png'
const ICON_DISABLED = 'assets/icon-128-disabled.png'
const STATISTICS_DELAY = 1000
// Firefox reports srcset/<picture> images as `imageset`; Chromium rejects it.
const IS_FIREFOX = self.location.protocol === 'moz-extension:'
const IMAGE_REQUEST_TYPES = IS_FIREFOX ? [...IMAGE_TYPES, 'imageset'] : IMAGE_TYPES

/**
 * The service worker is shut down when idle, so settings live in storage and
 * are cached here only for the lifetime of the worker.
 */
let cachedState = null
let statisticsTimer = null

async function getState() {
  if (cachedState === null) {
    const storedState = await chrome.storage.local.get(null)
    cachedState = { ...defaultState, ...storedState, isWebpSupported: true }
    cachedState.statistics = {
      ...defaultState.statistics,
      ...(storedState.statistics || {})
    }

    if (PUBLIC_PROXY.test(cachedState.proxyUrl || '')) {
      cachedState.proxyUrl = ''
      chrome.storage.local.set({ proxyUrl: '' })
    }
  }

  return cachedState
}

/**
 * DNR updates are read-modify-write, so concurrent calls (install, settings
 * change, tab events) are queued to stop them from overwriting each other.
 */
let updateQueue = Promise.resolve()
function serialize(task) {
  updateQueue = updateQueue.then(task, task)
  return updateQueue
}

function syncRules() {
  return serialize(async () => {
    // Read storage directly: the cached state may predate the change that
    // triggered this sync.
    const storedState = await chrome.storage.local.get(null)
    const rules = buildDynamicRules(
      { ...defaultState, ...storedState, isWebpSupported: true },
      IMAGE_REQUEST_TYPES
    )

    try {
      const currentRules = await chrome.declarativeNetRequest.getDynamicRules()
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: currentRules.map(rule => rule.id),
        addRules: rules
      })
    } catch (error) {
      console.error('Bandwidth Hero: unable to install request rules', error)
    }
  })
}

/**
 * Browser and extension pages never have their images compressed. Images
 * hosted on localhost or a private network are excluded by a request rule.
 * Site rules can disable compression for specific hosts or entire domains.
 */
function isDisabledPage(url, state) {
  if (!/^https?:/i.test(url || '')) return true

  const hostname = hostOf(url)
  if (hostname === null) return false

  // Check if siteRules has a match
  if (state.siteRules && Array.isArray(state.siteRules)) {
    const matched = matchingRule(url, state.siteRules)
    if (matched) return true
  }

  return false
}

async function refreshIcon(tabId) {
  const state = await getState()
  const tab = await chrome.tabs.get(tabId).catch(() => null)
  if (!tab) return

  const isEnabled = state.enabled && !isDisabledPage(tab.url, state)
  chrome.action
    .setIcon({ tabId, path: isEnabled ? ICON_ENABLED : ICON_DISABLED })
    .catch(() => {})
}

async function refreshAllIcons() {
  const tabs = await chrome.tabs.query({}).catch(() => [])
  tabs.forEach(tab => refreshIcon(tab.id))
}

function scheduleStatisticsSave() {
  if (statisticsTimer !== null) return
  statisticsTimer = setTimeout(() => {
    statisticsTimer = null
    chrome.storage.local.set({ statistics: cachedState.statistics })
  }, STATISTICS_DELAY)
}

function recordStatistics(bytesProcessed, bytesSaved) {
  if (!cachedState) return

  cachedState.statistics.filesProcessed += 1
  cachedState.statistics.bytesProcessed += bytesProcessed
  cachedState.statistics.bytesSaved += bytesSaved

  scheduleStatisticsSave()
}

function recordFallback() {
  if (!cachedState) return

  const fallbacks =
    typeof cachedState.statistics.filesFallback === 'number'
      ? cachedState.statistics.filesFallback
      : 0
  cachedState.statistics.filesFallback = fallbacks + 1
  scheduleStatisticsSave()
}

const fallbackManager = createFallbackManager({
  chrome,
  getState,
  onFallback: recordFallback,
  imageTypes: IMAGE_REQUEST_TYPES
})

// Host-level proxy failure tracking only needs to see requests to the
// configured proxy URL.
let proxyListeners = null
let proxyListenerKey = ''

function stopProxyFailureListeners() {
  if (!proxyListeners) return
  try {
    chrome.webRequest.onCompleted.removeListener(proxyListeners.completed)
    chrome.webRequest.onErrorOccurred.removeListener(proxyListeners.errored)
    if (proxyListeners.headers) {
      chrome.webRequest.onHeadersReceived.removeListener(proxyListeners.headers)
    }
  } catch (e) {}
  proxyListeners = null
  proxyListenerKey = ''
}

function syncProxyFailureListeners(state) {
  const proxyUrl = ((state && state.proxyUrl) || '').trim()
  const pattern = proxyUrlPattern(proxyUrl)
  const active = !!(state && isProxying(state, proxyUrl) && pattern)
  const key = active ? pattern : ''
  if (key === proxyListenerKey) return

  stopProxyFailureListeners()
  if (!active) return

  // Firefox reports failed image HTTP responses (400/500/text) as
  // onErrorOccurred without a status code, so remember the headers from the
  // non-blocking onHeadersReceived event until the request finishes or errors.
  const responseMeta = new Map()

  const headers = details => {
    if (!isProxyRequestUrl(details.url, proxyUrl)) return
    responseMeta.set(details.requestId, {
      statusCode: details.statusCode,
      responseHeaders: details.responseHeaders
    })
  }
  const completed = details => {
    const meta = responseMeta.get(details.requestId)
    responseMeta.delete(details.requestId)
    if (!isProxyRequestUrl(details.url, proxyUrl)) return
    const enriched = meta
      ? {
          ...details,
          statusCode:
            details.statusCode !== undefined ? details.statusCode : meta.statusCode,
          responseHeaders: details.responseHeaders || meta.responseHeaders
        }
      : details
    fallbackManager.recordProxyCompleted(enriched).catch(() => {})
  }
  const errored = details => {
    const meta = responseMeta.get(details.requestId)
    responseMeta.delete(details.requestId)
    if (!isProxyRequestUrl(details.url, proxyUrl)) return
    if (meta && evaluateProxyResponse(meta).failure) {
      fallbackManager.recordProxyCompleted({ ...details, ...meta }).catch(() => {})
      return
    }
    fallbackManager.recordProxyError(details).catch(() => {})
  }
  const filter = { urls: [pattern], types: IMAGE_REQUEST_TYPES }

  try {
    chrome.webRequest.onCompleted.addListener(completed, filter, ['responseHeaders'])
    chrome.webRequest.onErrorOccurred.addListener(errored, filter)
  } catch (error) {
    console.error('Bandwidth Hero: unable to watch proxy failures', error)
    stopProxyFailureListeners()
    return
  }

  let headersListener = null
  try {
    if (chrome.webRequest.onHeadersReceived) {
      chrome.webRequest.onHeadersReceived.addListener(headers, filter, ['responseHeaders'])
      headersListener = headers
    }
  } catch (error) {
    console.error('Bandwidth Hero: unable to watch proxy headers', error)
  }

  proxyListeners = { completed, errored, headers: headersListener }
  proxyListenerKey = key
}

function refreshProxyFailureListeners() {
  if (cachedState) {
    syncProxyFailureListeners(cachedState)
    return Promise.resolve()
  }
  return getState()
    .then(syncProxyFailureListeners)
    .catch(() => {})
}

async function openSetupIfNeeded() {
  const state = await getState()
  if (!state.enabled) return
  // Firefox can install an MV3 extension without its host permissions, and
  // then every request rule silently does nothing. The setup page asks for it.
  if (state.proxyUrl === '' || !(await hasHostAccess())) {
    chrome.tabs.create({ url: 'setup.html' })
  }
}

function hostOf(url) {
  try {
    return new URL(url).hostname
  } catch (e) {
    return null
  }
}

/**
 * Retrieve saved bytes info from response headers and update the counters the
 * popup displays.
 */
chrome.webRequest.onCompleted.addListener(
  ({ fromCache, responseHeaders }) => {
    if (fromCache) return

    const bytesSaved = getHeaderValue(responseHeaders, 'x-bytes-saved')
    const bytesProcessed = getHeaderValue(responseHeaders, 'x-original-size')
    if (bytesSaved === false || bytesProcessed === false) return

    recordStatistics(bytesProcessed, bytesSaved)
  },
  { urls: ['<all_urls>'], types: [...IMAGE_REQUEST_TYPES, 'xmlhttprequest'] },
  ['responseHeaders']
)

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== 'bh-fallback') return

  fallbackManager
    .handleMessage(message, sender)
    .then(sendResponse)
    .catch(error => {
      console.error('Bandwidth Hero: fallback message failed', error)
      sendResponse({ retry: false })
    })
  return true
})

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return

  const changedKeys = Object.keys(changes)
  if (cachedState !== null) {
    changedKeys.forEach(key => {
      cachedState[key] = changes[key].newValue
    })
    if (cachedState.statistics) {
      cachedState.statistics = { ...defaultState.statistics, ...cachedState.statistics }
    }
  }

  if (changedKeys.includes('proxyUrl') || changedKeys.includes('enabled')) {
    refreshProxyFailureListeners()
    fallbackManager.clearAll().catch(error => {
      console.error('Bandwidth Hero: unable to clear fallback rules', error)
    })
  }

  if (changedKeys.some(key => RULE_KEYS.includes(key))) {
    syncRules()
    refreshAllIcons()
  }
})

chrome.tabs.onActivated.addListener(({ tabId }) => refreshIcon(tabId))

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === 'complete') refreshIcon(tabId)
  if (
    (changeInfo.frameId === undefined || changeInfo.frameId === 0) &&
    changeInfo.status === 'loading' &&
    changeInfo.url
  ) {
    fallbackManager.resetTab(tabId).catch(() => {})
  }
})

chrome.runtime.onInstalled.addListener(() => {
  // Earlier 3.0 test builds kept per-tab exemptions as session rules. Remove
  // every session rule on install/update as well as transient fallback state.
  fallbackManager.clearAll({ allSessionRules: true }).catch(() => {})
  syncRules()
  refreshAllIcons()
  refreshProxyFailureListeners()
  openSetupIfNeeded()
})

chrome.runtime.onStartup.addListener(() => {
  syncRules()
  refreshAllIcons()
  refreshProxyFailureListeners()
})

// Register the proxy failure listener as soon as persisted settings load.
refreshProxyFailureListeners()
