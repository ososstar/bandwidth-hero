import React from 'react'
import { HashRouter as Router, Route } from 'react-router-dom'
import Header from '../components/Header'
import Home from '../components/Home'
import Footer from '../components/Footer'
import parseUrl from '../utils/parseUrl'
import defaults from '../defaults'
import { addRule, removeRule } from '../utils/siteRules'

export default class Popup extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      enabled: props.enabled,
      statistics: props.statistics,
      siteRules: props.siteRules || [],
      disabledHosts: props.disabledHosts || [],
      convertBw: props.convertBw,
      compressionLevel: props.compressionLevel,
      isWebpSupported: props.isWebpSupported,
      proxyUrl: props.proxyUrl,
      relaxCsp: props.relaxCsp
    }
    if(!chrome.storage.onChanged.hasListener(this.stateWasUpdatedFromBackground)){
        chrome.storage.onChanged.addListener(this.stateWasUpdatedFromBackground);
    }
  }

  enableSwitchWasChanged = () => {
    this.setState(prevState => {
        let enabled = { enabled: !prevState.enabled }
        chrome.storage.local.set(enabled)
        return enabled
      }
    )
  }

  siteWasDisabled = () => {
    const { hostname } = parseUrl(this.props.currentUrl)
    if (!hostname) return
    
    const lowerHostname = hostname.toLowerCase()
    this.setState(
      prevState => {
        const newRules = addRule(prevState.siteRules, lowerHostname, 'host')
        const siteRules = { siteRules: newRules }
        chrome.storage.local.set(siteRules)
        return siteRules
      }
    )
  }

  siteWasEnabled = () => {
    const { hostname } = parseUrl(this.props.currentUrl)
    if (!hostname) return
    
    const lowerHostname = hostname.toLowerCase()
    this.setState(
      prevState => {
        const newRules = removeRule(prevState.siteRules, lowerHostname, 'host')
        const siteRules = { siteRules: newRules }
        chrome.storage.local.set(siteRules)
        return siteRules
      }
    )
  }

  handleSiteRuleAdd = (value, scope, removeExisting = false) => {
    this.setState(
      prevState => {
        let newRules = prevState.siteRules
        
        // If removeExisting is true, first try to remove any matching rule
        if (removeExisting) {
          newRules = removeRule(newRules, value, scope)
        }
        
        const siteRules = { siteRules: addRule(newRules, value, scope) }
        chrome.storage.local.set(siteRules)
        return siteRules
      }
    )
  }

  handleSiteRuleRemove = (value, scope) => {
    this.setState(
      prevState => {
        const siteRules = { siteRules: removeRule(prevState.siteRules, value, scope) }
        chrome.storage.local.set(siteRules)
        return siteRules
      }
    )
  }

  convertBwWasChanged = () => {
    this.setState(prevState => {
        let convertBw = { convertBw: !prevState.convertBw }
        chrome.storage.local.set(convertBw)
        return convertBw
      }
    )
  }

  relaxCspWasChanged = () => {
    this.setState(prevState => {
        let relaxCsp = { relaxCsp: !prevState.relaxCsp }
        chrome.storage.local.set(relaxCsp)
        return relaxCsp
      }
    )
  }

  compressionLevelWasChanged = (_, { value }) => {
    this.setState(() => {
        let compressionLvl = {compressionLevel: value }
        chrome.storage.local.set(compressionLvl)
        return compressionLvl
      }
    )
  }

  /**
   * Receive state changes from background process and update UI.
   */
  stateWasUpdatedFromBackground = changes => {
    var changedItems = Object.keys(changes)
    for (var item of changedItems) {
        if( this.state[item] !== changes[item].newValue){
            this.setState( { [item]: changes[item].newValue } )
        }
    }
  }

  render() {
    return (
      <Router>
        <div>
          <Header enabled={this.state.enabled} onChange={this.enableSwitchWasChanged} />
          <Route
            exact
            path="/"
            render={() => (
              <Home
                {...this.state}
                currentUrl={this.props.currentUrl}
                onSiteDisable={this.siteWasDisabled}
                onSiteEnable={this.siteWasEnabled}
                onSiteRuleAdd={this.handleSiteRuleAdd}
                onSiteRuleRemove={this.handleSiteRuleRemove}
                convertBwOnChange={this.convertBwWasChanged}
                compressionLevelOnChange={this.compressionLevelWasChanged}
                relaxCspOnChange={this.relaxCspWasChanged}
              />
            )}
          />
          <Footer />
        </div>
      </Router>
    )
  }
}
