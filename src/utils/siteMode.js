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

export function siteHint({ mode, value, hostname, domain, fallbackCount }) {
  if (mode === 'host') return { text: `Off for ${value || hostname} only`, warn: false }
  if (mode === 'domain') {
    return { text: `Off for ${value || domain} and its subdomains`, warn: false }
  }
  const count = Number(fallbackCount) || 0
  if (count > 0) {
    return {
      text: `${count.toLocaleString()} image${count === 1 ? '' : 's'} here loaded from the original`,
      warn: true
    }
  }
  return { text: 'Compressing images on this site', warn: false }
}
