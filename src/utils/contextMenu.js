import { registrableDomain, addRule, removeRule } from './siteRules'

function httpHostname(url) {
  if (!url || typeof url !== 'string') return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const hostname = parsed.hostname.toLowerCase()
    return hostname || null
  } catch (e) {
    return null
  }
}

function configurableDomain(hostname) {
  if (!hostname) return null
  const stripped = hostname.startsWith('www.') ? hostname.slice(4) : hostname
  return registrableDomain(stripped) || stripped
}

function domainRuleMatches(value, hostname) {
  const ruleValue = String(value || '').toLowerCase()
  if (!ruleValue) return false
  return hostname === ruleValue || hostname.endsWith('.' + ruleValue)
}

/**
 * Checked/enabled state for the "Bandwidth Hero" context menu entries based on
 * the current tab URL and the stored site rules.
 */
export function contextMenuState({ currentUrl, siteRules = [], paused = false } = {}) {
  const hostname = httpHostname(currentUrl)
  const rules = Array.isArray(siteRules) ? siteRules : []
  const hostChecked =
    !!hostname &&
    rules.some(
      rule =>
        rule &&
        rule.scope === 'host' &&
        String(rule.value || '').toLowerCase() === hostname
    )
  const domainChecked =
    !!hostname &&
    rules.some(
      rule =>
        rule && rule.scope === 'domain' && domainRuleMatches(rule.value, hostname)
    )

  return {
    hostname,
    domain: hostname ? configurableDomain(hostname) : null,
    hostChecked,
    domainChecked,
    pauseChecked: !!paused,
    canDisable: !!hostname
  }
}

/**
 * Toggle the site rule for the current URL's host or domain. Returns the next
 * rules array, or null when the URL has no configurable http(s) host.
 */
export function toggleSiteRule(rules, currentUrl, scope = 'host') {
  const hostname = httpHostname(currentUrl)
  if (!hostname) return null
  const current = Array.isArray(rules) ? rules : []

  if (scope === 'domain') {
    const matched = current.find(
      rule =>
        rule && rule.scope === 'domain' && domainRuleMatches(rule.value, hostname)
    )
    if (matched) return removeRule(current, matched.value, 'domain')
    const domain = configurableDomain(hostname)
    return domain ? addRule(current, domain, 'domain') : null
  }

  const matched = current.find(
    rule =>
      rule &&
      rule.scope === 'host' &&
      String(rule.value || '').toLowerCase() === hostname
  )
  if (matched) return removeRule(current, matched.value, 'host')
  return addRule(current, hostname, 'host')
}

export default { contextMenuState, toggleSiteRule }
