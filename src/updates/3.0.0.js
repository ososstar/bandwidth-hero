/* @flow */
declare var chrome: any
import type { AppState } from '../types'

/**
 * 3.0.0 -> 3.1.0: add the fallback counter and turn the old flat
 * `disabledHosts` list into host-scoped site rules. `disabledHosts` is left
 * in storage so a rollback to 3.0.0 keeps working.
 */
module.exports = (state: AppState) => {
  let changed = false

  if (!state.statistics) state.statistics = {}
  if (typeof state.statistics.filesFallback !== 'number') {
    state.statistics.filesFallback = 0
    changed = true
  }

  const hasRules = Array.isArray(state.siteRules) && state.siteRules.length > 0
  if (!hasRules && Array.isArray(state.disabledHosts)) {
    const now = Date.now()
    const seen = new Set()
    const siteRules = []
    state.disabledHosts.forEach(host => {
      if (!host || typeof host !== 'string') return
      const value = host.trim().toLowerCase()
      if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(value) || seen.has(value)) return
      seen.add(value)
      siteRules.push({ value, scope: 'host', added: now })
    })
    if (siteRules.length > 0) {
      state.siteRules = siteRules
      changed = true
    }
  }

  if (changed) chrome.storage.local.set(state)
}
