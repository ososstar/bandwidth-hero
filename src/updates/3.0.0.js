/* @flow */
declare var chrome: any

module.exports = (state) => {
  // Migrate disabledHosts to siteRules for version 3.0.0
  // This handles users who have disabledHosts but no siteRules yet
  if (state.disabledHosts && Array.isArray(state.disabledHosts) && 
      (!state.siteRules || !Array.isArray(state.siteRules) || state.siteRules.length === 0)) {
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
