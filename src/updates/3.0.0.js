/* @flow */
declare var chrome: any
import type { AppState } from '../types'

module.exports = (state: AppState) => {
  if (!state.statistics) state.statistics = {}
  if (typeof state.statistics.filesFallback !== 'number') {
    state.statistics.filesFallback = 0
    chrome.storage.local.set(state)
  }
}
