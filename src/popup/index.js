import React from 'react'
import Toast from '../components/Toast'
import MainScreen from '../components/MainScreen'
import AdvancedScreen from '../components/AdvancedScreen'
import defaults from '../defaults'
import { addRule, removeRule } from '../utils/siteRules'
import { pageHostname, applySiteMode } from '../utils/siteMode'

const SAVED_TOAST = 'Saved — applies to newly loaded images'

function sameRules(a, b) {
  return a.length === b.length && a.every((rule, i) => rule === b[i])
}

export default class Popup extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      enabled: props.enabled !== undefined ? props.enabled : defaults.enabled,
      statistics: { ...defaults.statistics, ...(props.statistics || {}) },
      siteRules: Array.isArray(props.siteRules) ? props.siteRules : [],
      convertBw: props.convertBw !== undefined ? props.convertBw : defaults.convertBw,
      compressionLevel:
        props.compressionLevel !== undefined ? props.compressionLevel : defaults.compressionLevel,
      isWebpSupported: !!props.isWebpSupported,
      proxyUrl: props.proxyUrl || '',
      relaxCsp: props.relaxCsp !== undefined ? props.relaxCsp : defaults.relaxCsp,
      screen: 'main',
      skippedHosts: [],
      fallbackCount: 0,
      toast: null
    }
    this.toastCounter = 0
    this.mounted = false
  }

  componentDidMount() {
    this.mounted = true
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(this.handleStorageChanged)
    }
    this.loadFallbackCount()
    this.loadSkippedHosts()
  }

  componentWillUnmount() {
    this.mounted = false
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.removeListener(this.handleStorageChanged)
    }
  }

  persist = patch => {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return
    try {
      chrome.storage.local.set(patch)
    } catch (e) {}
  }

  loadFallbackCount() {
    if (
      typeof chrome === 'undefined' ||
      !chrome.storage ||
      !chrome.storage.session ||
      this.props.tabId === undefined
    ) {
      return
    }
    try {
      const result = chrome.storage.session.get('fallbackCounts')
      if (result && typeof result.then === 'function') {
        result.then(stored => this.applyFallbackCount(stored)).catch(() => {})
      } else if (typeof chrome.storage.session.get === 'function') {
        chrome.storage.session.get('fallbackCounts', stored => {
          this.applyFallbackCount(stored)
        })
      }
    } catch (e) {}
  }

  applyFallbackCount(stored) {
    if (!this.mounted) return
    const counts = (stored && stored.fallbackCounts) || {}
    const count = Number(counts[String(this.props.tabId)]) || 0
    if (count !== this.state.fallbackCount) this.setState({ fallbackCount: count })
  }

  async loadSkippedHosts() {
    if (typeof chrome === 'undefined') return
    try {
      if (chrome.storage && chrome.storage.session) {
        const result = await chrome.storage.session.get('skippedHosts')
        if (result && Array.isArray(result.skippedHosts)) {
          if (this.mounted) this.setState({ skippedHosts: result.skippedHosts })
          return
        }
      }
    } catch (e) {}
    try {
      if (chrome.runtime && chrome.runtime.sendMessage) {
        const response = await chrome.runtime.sendMessage({ action: 'getSkippedHosts' })
        if (this.mounted && response && Array.isArray(response.skippedHosts)) {
          this.setState({ skippedHosts: response.skippedHosts })
        }
      }
    } catch (e) {}
  }

  handleStorageChanged = (changes, areaName) => {
    if (!this.mounted) return

    if (areaName === 'local') {
      const patch = {}
      let hasChanges = false
      const keys = [
        'enabled',
        'siteRules',
        'convertBw',
        'compressionLevel',
        'relaxCsp',
        'proxyUrl',
        'isWebpSupported'
      ]
      keys.forEach(key => {
        if (changes[key]) {
          patch[key] = changes[key].newValue
          hasChanges = true
        }
      })
      if (changes.statistics) {
        patch.statistics = { ...defaults.statistics, ...(changes.statistics.newValue || {}) }
        hasChanges = true
      }
      if (hasChanges) this.setState(patch)
      return
    }

    if (areaName === 'session' && changes.skippedHosts) {
      const next = changes.skippedHosts.newValue
      this.setState({ skippedHosts: Array.isArray(next) ? next : [] })
    }

    if (areaName === 'session' && changes.fallbackCounts) {
      const counts = changes.fallbackCounts.newValue || {}
      const count = Number(counts[String(this.props.tabId)]) || 0
      this.setState({ fallbackCount: count })
    }
  }

  showToast = undo => {
    const id = ++this.toastCounter
    this.setState({
      toast: { id, message: SAVED_TOAST, undo }
    })
  }

  dismissToast = id => {
    this.setState(prevState =>
      prevState.toast && prevState.toast.id === id ? { toast: null } : null
    )
  }

  undoToast = () => {
    const toast = this.state.toast
    if (!toast) return
    this.setState({ toast: null }, () => {
      if (typeof toast.undo === 'function') toast.undo()
    })
  }

  applySetting(key, value) {
    const previous = this.state[key]
    this.setState({ [key]: value })
    this.persist({ [key]: value })
    this.showToast(() => {
      this.setState({ [key]: previous })
      this.persist({ [key]: previous })
    })
  }

  handleToggleEnabled = () => {
    this.applySetting('enabled', !this.state.enabled)
  }

  handleConvertBwChange = () => {
    this.applySetting('convertBw', !this.state.convertBw)
  }

  handleRelaxCspChange = () => {
    this.applySetting('relaxCsp', !this.state.relaxCsp)
  }

  handleCompressionLevelChange = value => {
    const level = parseInt(value, 10) || 40
    if (level === parseInt(this.state.compressionLevel, 10)) return
    this.applySetting('compressionLevel', level)
  }

  handleProxySave = value => {
    this.applySetting('proxyUrl', value)
  }

  applySiteRules(nextRules, previousRules) {
    if (!nextRules || nextRules === previousRules) return
    this.setState({ siteRules: nextRules })
    this.persist({ siteRules: nextRules })
    this.showToast(() => {
      this.setState({ siteRules: previousRules })
      this.persist({ siteRules: previousRules })
    })
  }

  handleSiteModeChange = mode => {
    const hostname = pageHostname(this.props.currentUrl)
    if (!hostname) return
    const previous = this.state.siteRules
    const next = applySiteMode(previous, hostname, mode)
    if (sameRules(next, previous)) return
    this.applySiteRules(next, previous)
  }

  handleSiteRuleAdd = (value, scope) => {
    const previous = this.state.siteRules
    const next = addRule(previous, value, scope)
    if (sameRules(next, previous)) return
    this.applySiteRules(next, previous)
  }

  handleSiteRuleRemove = (value, scope) => {
    const previous = this.state.siteRules
    const next = removeRule(previous, value, scope)
    if (next.length === previous.length) return
    this.applySiteRules(next, previous)
  }

  handleResetStatistics = () => {
    const previous = { ...defaults.statistics, ...(this.state.statistics || {}) }
    const next = { ...defaults.statistics }
    this.setState({ statistics: next })
    this.persist({ statistics: next })
    this.showToast(() => {
      this.setState({ statistics: previous })
      this.persist({ statistics: previous })
    })
  }

  openAdvanced = () => this.setState({ screen: 'advanced', toast: null })

  openMain = () => this.setState({ screen: 'main', toast: null })

  render() {
    const { screen } = this.state

    return (
      <div className={`popup-shell popup-shell-${screen}`}>
        {screen === 'main' ? (
          <MainScreen
            enabled={this.state.enabled}
            onToggleEnabled={this.handleToggleEnabled}
            statistics={this.state.statistics}
            onResetStatistics={this.handleResetStatistics}
            hostname={pageHostname(this.props.currentUrl)}
            siteRules={this.state.siteRules}
            fallbackCount={this.state.fallbackCount}
            onSiteModeChange={this.handleSiteModeChange}
            onOpenAdvanced={this.openAdvanced}
          />
        ) : (
          <AdvancedScreen
            onBack={this.openMain}
            compressionLevel={this.state.compressionLevel}
            isWebpSupported={this.state.isWebpSupported}
            convertBw={this.state.convertBw}
            relaxCsp={this.state.relaxCsp}
            siteRules={this.state.siteRules}
            skippedHosts={this.state.skippedHosts}
            proxyUrl={this.state.proxyUrl}
            onLevelChange={this.handleCompressionLevelChange}
            onConvertBwChange={this.handleConvertBwChange}
            onRelaxCspChange={this.handleRelaxCspChange}
            onRuleAdd={this.handleSiteRuleAdd}
            onRuleRemove={this.handleSiteRuleRemove}
            onProxySave={this.handleProxySave}
          />
        )}
        <Toast toast={this.state.toast} onUndo={this.undoToast} onDismiss={this.dismissToast} />
      </div>
    )
  }
}
