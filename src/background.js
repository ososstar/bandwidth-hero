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
import { contextMenuState, toggleSiteRule } from './utils/contextMenu'

const RULE_KEYS = ['enabled', 'proxyUrl', 'convertBw', 'compressionLevel', 'relaxCsp', 'siteRules']
const PUBLIC_PROXY = /compressor\.bandwidth-hero\.com/i
const ICON_ENABLED = 'assets/icon-128.png'
const ICON_DISABLED = 'assets/icon-128-disabled.png'
const STATISTICS_DELAY = 1000
const MENU_ROOT_ID = 'bh-root'
const MENU_LOAD_ORIGINAL_ID = 'bh-load-original'
const MENU_DISABLE_HOST_ID = 'bh-disable-host'
const MENU_DISABLE_DOMAIN_ID = 'bh-disable-domain'
const MENU_PAUSE_TAB_ID = 'bh-pause-tab'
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

function updateMenuItem(id, properties) {
  if (!chrome.contextMenus || typeof chrome.contextMenus.update !== 'function') return
  try {
    const result = chrome.contextMenus.update(id, properties, () => {
      void chrome.runtime.lastError
    })
    if (result && typeof result.catch === 'function') result.catch(() => {})
  } catch (e) {}
}

function setupContextMenus() {
  if (!chrome.contextMenus || typeof chrome.contextMenus.removeAll !== 'function') return

  const create = properties => {
    try {
      const result = chrome.contextMenus.create(properties, () => {
        void chrome.runtime.lastError
      })
      if (result && typeof result.catch === 'function') result.catch(() => {})
    } catch (e) {}
  }

  try {
    const result = chrome.contextMenus.removeAll(() => {
      create({
        id: MENU_ROOT_ID,
        title: 'Bandwidth Hero',
        contexts: ['image', 'page']
      })
      create({
        id: MENU_LOAD_ORIGINAL_ID,
        parentId: MENU_ROOT_ID,
        title: 'Load original image',
        contexts: ['image']
      })
      create({
        id: MENU_DISABLE_HOST_ID,
        parentId: MENU_ROOT_ID,
        title: 'Disable on this host',
        contexts: ['image', 'page'],
        type: 'checkbox',
        checked: false
      })
      create({
        id: MENU_DISABLE_DOMAIN_ID,
        parentId: MENU_ROOT_ID,
        title: 'Disable on this domain',
        contexts: ['image', 'page'],
        type: 'checkbox',
        checked: false
      })
      create({
        id: MENU_PAUSE_TAB_ID,
        parentId: MENU_ROOT_ID,
        title: 'Pause compression on this tab until reload',
        contexts: ['image', 'page'],
        type: 'checkbox',
        checked: false
      })
      refreshActiveContextMenus()
    })
    if (result && typeof result.catch === 'function') result.catch(() => {})
  } catch (e) {}
}

async function refreshContextMenuForTab(tab) {
  if (!tab || typeof tab.id !== 'number') return
  try {
    const [state, paused] = await Promise.all([
      getState(),
      fallbackManager.getTabPaused(tab.id)
    ])
    const info = contextMenuState({
      currentUrl: tab.url || tab.pendingUrl || '',
      siteRules: state.siteRules,
      paused
    })
    updateMenuItem(MENU_LOAD_ORIGINAL_ID, { enabled: true })
    updateMenuItem(MENU_DISABLE_HOST_ID, {
      checked: info.hostChecked,
      enabled: info.canDisable
    })
    updateMenuItem(MENU_DISABLE_DOMAIN_ID, {
      checked: info.domainChecked,
      enabled: info.canDisable
    })
    updateMenuItem(MENU_PAUSE_TAB_ID, {
      checked: info.pauseChecked,
      enabled: info.canDisable
    })
  } catch (e) {}
}

function refreshActiveContextMenus() {
  if (!chrome.tabs || typeof chrome.tabs.query !== 'function') return
  try {
    const result = chrome.tabs.query(
      { active: true, currentWindow: true },
      tabs => {
        void chrome.runtime.lastError
        ;(tabs || []).forEach(tab => refreshContextMenuForTab(tab))
      }
    )
    if (result && typeof result.then === 'function') {
      result
        .then(tabs => (tabs || []).forEach(tab => refreshContextMenuForTab(tab)))
        .catch(() => {})
    }
  } catch (e) {}
}

function refreshTabContextMenu(tabId) {
  if (typeof tabId !== 'number' || !chrome.tabs || typeof chrome.tabs.get !== 'function') return
  try {
    const result = chrome.tabs.get(tabId, tab => {
      void chrome.runtime.lastError
      if (tab) refreshContextMenuForTab(tab)
    })
    if (result && typeof result.then === 'function') {
      result.then(tab => refreshContextMenuForTab(tab)).catch(() => {})
    }
  } catch (e) {}
}

async function toggleSiteRuleFromMenu(scope, url) {
  try {
    const stored = await chrome.storage.local.get('siteRules')
    const rules = stored && Array.isArray(stored.siteRules) ? stored.siteRules : []
    const next = toggleSiteRule(rules, url, scope)
    if (!next) return
    await chrome.storage.local.set({ siteRules: next })
  } catch (error) {
    console.error('Bandwidth Hero: unable to update site rule from menu', error)
  }
}

function handleContextMenuClick(info, tab) {
  if (!info) return
  const tabId = tab && typeof tab.id === 'number' ? tab.id : null

  if (info.menuItemId === MENU_LOAD_ORIGINAL_ID) {
    if (tabId === null || !info.srcUrl) return
    const options = { frameId: typeof info.frameId === 'number' ? info.frameId : 0 }
    try {
      const result = chrome.tabs.sendMessage(
        tabId,
        { type: 'bh-force-fallback', url: info.srcUrl },
        options,
        () => {
          void chrome.runtime.lastError
        }
      )
      if (result && typeof result.catch === 'function') result.catch(() => {})
    } catch (e) {}
    return
  }

  if (info.menuItemId === MENU_DISABLE_HOST_ID || info.menuItemId === MENU_DISABLE_DOMAIN_ID) {
    const scope = info.menuItemId === MENU_DISABLE_DOMAIN_ID ? 'domain' : 'host'
    const url = (tab && (tab.url || tab.pendingUrl)) || info.pageUrl || ''
    toggleSiteRuleFromMenu(scope, url)
    return
  }

  if (info.menuItemId === MENU_PAUSE_TAB_ID) {
    if (tabId === null) return
    fallbackManager
      .getTabPaused(tabId)
      .then(paused => fallbackManager.setTabPause(tabId, !paused))
      .then(() => {
        if (tab && typeof tab.id === 'number') refreshContextMenuForTab(tab)
        else refreshTabContextMenu(tabId)
      })
      .catch(() => {})
  }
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
    fallbackManager
      .clearAll()
      .then(() => refreshActiveContextMenus())
      .catch(error => {
        console.error('Bandwidth Hero: unable to clear fallback rules', error)
      })
  }

  if (changedKeys.some(key => RULE_KEYS.includes(key))) {
    syncRules()
    refreshAllIcons()
  }

  if (changedKeys.includes('siteRules')) refreshActiveContextMenus()
})

if (chrome.contextMenus && chrome.contextMenus.onClicked) {
  chrome.contextMenus.onClicked.addListener(handleContextMenuClick)
}

chrome.tabs.onActivated.addListener(({ tabId }) => {
  refreshIcon(tabId)
  refreshTabContextMenu(tabId)
})

chrome.tabs.onRemoved.addListener(tabId => {
  fallbackManager.clearTabPause(tabId).catch(() => {})
})

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const topFrame = changeInfo.frameId === undefined || changeInfo.frameId === 0
  if (changeInfo.url || changeInfo.status === 'complete') refreshIcon(tabId)
  if (topFrame && changeInfo.status === 'loading' && changeInfo.url) {
    fallbackManager.resetTab(tabId).catch(() => {})
  }
  if (topFrame && changeInfo.status === 'loading') {
    fallbackManager
      .clearTabPause(tabId)
      .then(() => {
        if (tab && typeof tab.id === 'number') refreshContextMenuForTab(tab)
        else refreshTabContextMenu(tabId)
      })
      .catch(() => {})
  } else if (changeInfo.url || changeInfo.status === 'complete') {
    refreshContextMenuForTab(tab || { id: tabId, url: changeInfo.url || '' })
  }
})

chrome.runtime.onInstalled.addListener(() => {
  // Earlier 3.0 test builds kept per-tab exemptions as session rules. Remove
  // every session rule on install/update as well as transient fallback state.
  fallbackManager.clearAll({ allSessionRules: true }).catch(() => {})
  syncRules()
  refreshAllIcons()
  refreshProxyFailureListeners()
  setupContextMenus()
  openSetupIfNeeded()
})

chrome.runtime.onStartup.addListener(() => {
  syncRules()
  refreshAllIcons()
  refreshProxyFailureListeners()
  setupContextMenus()
})

// Register the proxy failure listener as soon as persisted settings load.
refreshProxyFailureListeners()
