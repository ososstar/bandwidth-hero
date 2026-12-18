import parseUrl from './parseUrl'
import { addRule, removeRule, registrableDomain } from './siteRules'

export const SITE_MODES = [
  { value: 'on', label: 'Compress' },
  { value: 'host', label: 'Skip host' },
  { value: 'domain', label: 'Skip domain' }
]

/** Hostname of an http(s) page URL, lowercase; '' for anything else. */
export function pageHostname(url) {
  if (!url) return ''
  try {
    const { schema, hostname } = parseUrl(url)
    if (!/^https?:/i.test(schema || '')) return ''
    return (hostname || '').toLowerCase()
  } catch (e) {
    return ''
  }
}

/** Every rule that currently applies to `hostname`. */
export function matchingRules(hostname, rules) {
  if (!hostname || !Array.isArray(rules)) return []
  return rules.filter(rule => {
    if (!rule || !rule.value || !rule.scope) return false
    const value = String(rule.value).toLowerCase()
    if (rule.scope === 'host') return hostname === value
    if (rule.scope === 'domain') return hostname === value || hostname.endsWith('.' + value)
    return false
  })
}

/**
 * Which of the three site options the current page is in, and the value the
 * governing rule has (for the hint line). A domain rule wins over a host rule.
 */
export function siteState(hostname, rules) {
  const matches = matchingRules(hostname, rules)
  const domainRule = matches.find(rule => rule.scope === 'domain')
  if (domainRule) return { mode: 'domain', value: domainRule.value.toLowerCase() }
  const hostRule = matches.find(rule => rule.scope === 'host')
  if (hostRule) return { mode: 'host', value: hostRule.value.toLowerCase() }
  return { mode: 'on', value: '' }
}

/**
 * New rules array after choosing `mode` for `hostname`:
 *  - on:     removes every rule that matches the host
 *  - host:   exact-host rule only (matching domain rules are removed)
 *  - domain: registrable-domain rule (an already matching domain rule is kept;
 *            the exact-host rule becomes redundant and is removed)
 */
export function applySiteMode(rules, hostname, mode) {
  const current = Array.isArray(rules) ? rules : []
  if (!hostname) return current
  let next = current

  if (mode === 'on') {
    matchingRules(hostname, current).forEach(rule => {
      next = removeRule(next, rule.value, rule.scope)
    })
    return next
  }

  if (mode === 'host') {
    matchingRules(hostname, current)
      .filter(rule => rule.scope === 'domain')
      .forEach(rule => {
        next = removeRule(next, rule.value, 'domain')
      })
    return addRule(next, hostname, 'host')
  }

  if (mode === 'domain') {
    const hasDomainRule = matchingRules(hostname, current).some(rule => rule.scope === 'domain')
    next = removeRule(next, hostname, 'host')
    if (!hasDomainRule) next = addRule(next, registrableDomain(hostname) || hostname, 'domain')
    return next
  }

  return current
}

/**
 * Everything the "This site" address strip shows for `hostname`.
 *  - `mode`/`value` come from siteState (what is saved); `preview` is an option
 *    the user is hovering or focusing, shown without being saved.
 * Returns the address split into `prefix` (subdomain part, with its trailing
 * dot) and `core` (registrable domain, or the broader rule value), how much of
 * each the shown option covers ('none' | 'light' | 'full'), and the rule line
 * and description text.
 */
export function siteStrip({ hostname, mode = 'on', value = '', fallbackCount = 0, preview = null }) {
  const host = String(hostname || '').toLowerCase()
  const isPreview = !!preview && preview !== mode
  const shown = isPreview ? preview : mode
  const defaultDomain = registrableDomain(host) || host
  const saved = !isPreview && value ? String(value).toLowerCase() : ''

  let core = defaultDomain
  if (shown === 'domain' && saved && (host === saved || host.endsWith('.' + saved))) core = saved
  const prefix = host.endsWith('.' + core) ? host.slice(0, host.length - core.length) : ''
  if (!prefix && host !== core) core = host
  const hasSubdomain = prefix !== ''

  const strip = {
    mode: shown,
    preview: isPreview,
    prefix,
    core,
    hasSubdomain,
    wildcard: shown === 'domain',
    prefixCover: shown === 'host' ? 'full' : shown === 'domain' ? 'light' : 'none',
    coreCover: shown === 'on' ? 'none' : 'full',
    ruleScope: shown === 'on' ? null : shown,
    ruleLabel: shown === 'host' ? 'Host' : shown === 'domain' ? 'Domain' : '',
    ruleValue: '',
    text: '',
    warn: false
  }

  let text
  if (shown === 'host') {
    strip.ruleValue = host
    text = hasSubdomain
      ? 'Only this exact site is skipped'
      : `Only ${host} is skipped, not its subdomains`
  } else if (shown === 'domain') {
    strip.ruleValue = core
    if (saved && core !== defaultDomain) {
      text = `Skipped by an existing rule for ${core} and its subdomains`
    } else if (hasSubdomain) text = 'This site and every subdomain are skipped'
    else text = `${core} and its subdomains are skipped`
  } else {
    const count = isPreview ? 0 : Number(fallbackCount) || 0
    if (count > 0) {
      strip.warn = true
      text = `${count.toLocaleString()} image${count === 1 ? '' : 's'} here loaded from the original`
    } else {
      text = 'Images here are compressed'
    }
  }
  strip.text = isPreview ? `Preview: ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text
  return strip
}
