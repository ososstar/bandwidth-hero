/**
 * Firefox treats MV3 host permissions as optional: the user can switch them
 * off in about:addons, and older releases didn't grant them at install. Without
 * them the declarativeNetRequest redirect and CSP rules match nothing. Chromium
 * grants them at install, but users can limit site access there too.
 */
const ALL_SITES = { origins: ['<all_urls>'] }

export function hasHostAccess() {
  if (!chrome.permissions || !chrome.permissions.contains) return Promise.resolve(true)
  return chrome.permissions.contains(ALL_SITES).catch(() => true)
}

export function requestHostAccess() {
  return chrome.permissions.request(ALL_SITES).catch(() => false)
}
