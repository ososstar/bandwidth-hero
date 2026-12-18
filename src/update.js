function ensureStatistics(state) {
  if (!state.statistics) state.statistics = {}
  if (typeof state.statistics.filesFallback !== 'number') {
    state.statistics.filesFallback = 0
    return true
  }
  return false
}

chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  if (reason === 'update') {
    chrome.storage.local.get(storedState => {
      try {
        require(`./updates/${previousVersion}.js`)(storedState)
      } catch (e) {}
      // Versions without their own update module still get new fields.
      if (ensureStatistics(storedState)) chrome.storage.local.set(storedState)
    })
  }
})
