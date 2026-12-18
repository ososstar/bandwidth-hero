import React from 'react'
import PopupHeader from '../components/PopupHeader'
import Footer from '../components/Footer'
import PopupTabs from '../components/PopupTabs'
import Toast from '../components/Toast'
import Overview from '../components/Overview'
import SiteRulesList from '../components/SiteRulesList'
import CompressionSettings from '../components/CompressionSettings'
import ServicePanel from '../components/ServicePanel'
import parseUrl from '../utils/parseUrl'
import defaults from '../defaults'
import { addRule, removeRule } from '../utils/siteRules'
import { normalizePopupTab } from '../utils/popupTabs'

const SAVED_TOAST = 'Saved — applies to newly loaded images'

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
      activeTab: normalizePopupTab(props.popupTab),
      sitesSkippedExpanded: false,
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
        result
          .then(stored => this.applyFallbackCount(stored))
          .catch(() => {})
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
      if (changes.popupTab) {
        const tab = normalizePopupTab(changes.popupTab.newValue)
        if (tab !== this.state.activeTab) {
          patch.activeTab = tab
          hasChanges = true
        }
      }
      if (hasChanges) this.setState(patch)
      return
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

  handleCompressionLevelChange = (_, data) => {
    const value = data && data.value !== undefined ? data.value : data
    const level = parseInt(value, 10) || 40
    this.applySetting('compressionLevel', level)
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

  handleSiteDisable = () => {
    const { hostname } = parseUrl(this.props.currentUrl)
    if (!hostname) return
    const previous = this.state.siteRules
    const next = addRule(previous, hostname.toLowerCase(), 'host')
    this.applySiteRules(next, previous)
  }

  handleSiteEnable = () => {
    const { hostname } = parseUrl(this.props.currentUrl)
    if (!hostname) return
    this.handleSiteRuleRemove(hostname.toLowerCase(), 'host')
  }

  handleSiteRuleAdd = (value, scope, removeExisting = false) => {
    const previous = this.state.siteRules
    if (removeExisting) {
      const next = removeRule(previous, value, scope)
      if (next.length === previous.length) return
      this.applySiteRules(next, previous)
      return
    }
    const next = addRule(previous, value, scope)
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

  setActiveTab = tab => {
    const nextTab = normalizePopupTab(tab)
    if (nextTab === this.state.activeTab) return
    this.setState({ activeTab: nextTab })
    this.persist({ popupTab: nextTab })
  }

  showSkippedFromOverview = () => {
    this.setState({ activeTab: 'sites', sitesSkippedExpanded: true })
    this.persist({ popupTab: 'sites' })
  }

  handleSkippedExpandedChange = expanded => {
    this.setState({ sitesSkippedExpanded: !!expanded })
  }

  render() {
    const { activeTab } = this.state

    return (
      <div className="popup-shell">
        <PopupHeader
          enabled={this.state.enabled}
          onChange={this.handleToggleEnabled}
          currentUrl={this.props.currentUrl}
          fallbackCount={this.state.fallbackCount}
        />
        <PopupTabs activeTab={activeTab} onChange={this.setActiveTab} />
        <main
          className="popup-content"
          id={`popup-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`popup-tab-${activeTab}`}
        >
          {activeTab === 'overview' && (
            <Overview
              statistics={this.state.statistics}
              siteRules={this.state.siteRules}
              currentUrl={this.props.currentUrl}
              onSiteDisable={this.handleSiteDisable}
              onSiteEnable={this.handleSiteEnable}
              onSiteRuleAdd={this.handleSiteRuleAdd}
              onSiteRuleRemove={this.handleSiteRuleRemove}
              onShowFallbacks={this.showSkippedFromOverview}
            />
          )}
          {activeTab === 'sites' && (
            <SiteRulesList
              siteRules={this.state.siteRules}
              skippedExpanded={this.state.sitesSkippedExpanded}
              onSkippedExpandedChange={this.handleSkippedExpandedChange}
              onAdd={this.handleSiteRuleAdd}
              onRemove={this.handleSiteRuleRemove}
            />
          )}
          {activeTab === 'compression' && (
            <CompressionSettings
              convertBw={this.state.convertBw}
              isWebpSupported={this.state.isWebpSupported}
              compressionLevel={this.state.compressionLevel}
              onConvertBwChange={this.handleConvertBwChange}
              onCompressionLevelChange={this.handleCompressionLevelChange}
              relaxCsp={this.state.relaxCsp}
              onRelaxCspChange={this.handleRelaxCspChange}
            />
          )}
          {activeTab === 'service' && (
            <ServicePanel
              proxyUrl={this.state.proxyUrl}
              onResetStatistics={this.handleResetStatistics}
            />
          )}
        </main>
        <Footer />
        <Toast toast={this.state.toast} onUndo={this.undoToast} onDismiss={this.dismissToast} />
      </div>
    )
  }
}
