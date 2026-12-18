/**
 * Site rules utilities for managing host and domain-based compression exclusions.
 * Uses the PSL (Public Suffix List) library to determine registrable domains.
 */

import psl from 'psl'

/**
 * Extracts the registrable domain (eregistrable domain) from a hostname.
 * For IPs and single-label hosts, returns the hostname itself.
 * Always returns lowercase.
 * @param {string} hostname - The hostname to analyze
 * @returns {string} The registrable domain, or the hostname itself for IPs/single-label hosts
 */
export function registrableDomain(hostname) {
  if (!hostname || typeof hostname !== 'string') return null
  
  const lower = hostname.toLowerCase()
  
  // Check if it's an IP address
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(lower)) {
    return lower
  }
  
  // Check if it's an IPv6 address
  if (/^\[[a-f0-9:]+\]$/i.test(lower) || /^[a-f0-9:]+$/.test(lower)) {
    return lower
  }
  
  // Check if it's a single-label hostname (no dots, or localhost)
  const parts = lower.split('.')
  if (parts.length === 1 || lower === 'localhost') {
    return lower
  }
  
  // Use PSL to get the registrable domain
  try {
    const parsed = psl.parse(lower)
    if (parsed.error) {
      // If PSL can't parse it, return the hostname as-is
      return lower
    }
    // If there's a listed suffix, use it
    if (parsed.listed) {
      return parsed.domain || lower
    }
    // No listed suffix, return the hostname
    return lower
  } catch (e) {
    // If PSL throws, return the hostname as-is
    return lower
  }
}

/**
 * Validates and normalizes a rule value from user input.
 * Accepts pasted URLs or hostnames, strips scheme/path/port.
 * For domain scope: also strips leading *. and www., then gets registrable domain.
 * For host scope: keeps www. as part of the exact hostname.
 * @param {string} input - The user input (URL, hostname, etc.)
 * @param {string} scope - 'host' or 'domain'
 * @returns {string|null} Normalized lowercase hostname, or null if invalid
 */
export function normalizeRuleValue(input, scope = 'host') {
  if (!input || typeof input !== 'string') return null
  
  let value = input.trim().toLowerCase()
  
  // Remove scheme (http://, https://, etc.)
  if (/^[a-z]+:\/\//i.test(value)) {
    value = value.replace(/^[a-z]+:\/\//i, '')
  }
  
  // Remove path and query string
  value = value.split('/')[0]
  value = value.split('?')[0]
  value = value.split('#')[0]
  
  // Remove port
  value = value.split(':')[0]
  
  // A leading wildcard only makes sense for domain scope
  if (value.startsWith('*.')) {
    if (scope !== 'domain') return null
    value = value.substring(2)
  }

  if (!value) return null
  
  // Validate hostname format
  // Must be at least 1 character, only contain valid hostname characters
  if (!/^[a-z0-9\-]+(\.[a-z0-9\-]+)*$/.test(value)) {
    return null
  }
  
  // For domain scope: strip leading *. and www., then get registrable domain
  if (scope === 'domain') {
    // Remove leading *. 
    if (value.startsWith('*.')) {
      value = value.substring(2)
    }
    // Remove leading www.
    if (value.startsWith('www.')) {
      value = value.substring(4)
    }
    // Get registrable domain
    const rd = registrableDomain(value)
    if (rd) {
      value = rd
    }
  }
  // For host scope: keep www. exactly as is (it's part of the hostname)
  
  if (!value) return null
  
  // Final validation: must have at least one dot for domain scope
  // (except for localhost and IP addresses)
  if (scope === 'domain') {
    // For domain scope, single-label names are only valid if they're special
    const isSpecial = ['localhost'].includes(value) || /^\d+.\d+.\d+.\d+$/.test(value)
    if (!isSpecial && value.indexOf('.') === -1) {
      return null
    }
  }
  
  return value
}

/**
 * Finds the matching rule for a given URL based on the site rules.
 * @param {string} url - The URL to check
 * @param {Array<{value: string, scope: 'host' | 'domain', added: number}>} rules - The site rules
 * @returns {Object|null} The matching rule, or null if no match
 */
export function matchingRule(url, rules) {
  if (!url || !rules || !Array.isArray(rules)) return null
  
  let hostname
  try {
    hostname = new URL(url).hostname.toLowerCase()
  } catch (e) {
    return null
  }
  
  for (const rule of rules) {
    if (!rule || !rule.value || !rule.scope) continue
    
    const ruleValue = rule.value.toLowerCase()
    
    if (rule.scope === 'host') {
      // Exact hostname match
      if (hostname === ruleValue) {
        return rule
      }
    } else if (rule.scope === 'domain') {
      // Domain match: hostname equals value or ends with .value
      if (hostname === ruleValue || hostname.endsWith('.' + ruleValue)) {
        return rule
      }
    }
  }
  
  return null
}

/**
 * Adds a rule to the rules array. Immutable and deduplicates.
 * @param {Array<{value: string, scope: 'host' | 'domain', added: number}>} rules - Current rules
 * @param {string} value - The rule value (normalized)
 * @param {string} scope - 'host' or 'domain'
 * @returns {Array} New array with the rule added (if not already present)
 */
export function addRule(rules, value, scope = 'host') {
  if (!value || typeof value !== 'string') return rules || []
  
  const normalizedValue = value.toLowerCase()
  const existingIndex = (rules || []).findIndex(
    r => r.value.toLowerCase() === normalizedValue && r.scope === scope
  )
  
  if (existingIndex !== -1) {
    // Already exists, return as-is (immutable)
    return rules
  }
  
  const newRule = {
    value: normalizedValue,
    scope: scope,
    added: Date.now()
  }
  
  return [...(rules || []), newRule]
}

/**
 * Removes a rule from the rules array. Immutable.
 * @param {Array<{value: string, scope: 'host' | 'domain', added: number}>} rules - Current rules
 * @param {string} value - The rule value to remove
 * @param {string} scope - The scope of the rule to remove
 * @returns {Array} New array without the rule
 */
export function removeRule(rules, value, scope = 'host') {
  if (!value || !rules || !Array.isArray(rules)) return rules || []
  
  const normalizedValue = value.toLowerCase()
  return rules.filter(
    r => !(r.value.toLowerCase() === normalizedValue && r.scope === scope)
  )
}

export default {
  registrableDomain,
  normalizeRuleValue,
  matchingRule,
  addRule,
  removeRule
}
