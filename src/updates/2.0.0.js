/* @flow */
declare var chrome: any

module.exports = (state) => {
  // Migrate disabledHosts to siteRules
  if (state.disabledHosts && Array.isArray(state.disabledHosts)) {
    const siteRules = []
    const now = Date.now()
    
    for (const host of state.disabledHosts) {
      if (!host || typeof host !== 'string') continue
      
      const trimmed = host.trim().toLowerCase()
      // Validate hostname format
      if (/^[a-z0-9\-]+(\.[a-z0-9\-]+)*$/.test(trimmed)) {
        siteRules.push({
          value: trimmed,
          scope: 'host',
          added: now
        })
      }
    }
    
    // Only set siteRules if we have valid entries
    if (siteRules.length > 0) {
      // Keep disabledHosts for rollback safety
      chrome.storage.local.set({ siteRules })
    }
  }
}
