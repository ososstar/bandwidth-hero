import React from 'react'
import { Menu } from 'semantic-ui-react'
import { POPUP_TABS, normalizePopupTab, nextPopupTabIndex } from '../utils/popupTabs'

export default class PopupTabs extends React.Component {
  constructor(props) {
    super(props)
    const active = normalizePopupTab(props.activeTab)
    this.state = {
      focusedIndex: Math.max(0, POPUP_TABS.findIndex(tab => tab.id === active))
    }
    this.tabRefs = []
  }

  componentDidUpdate(prevProps) {
    if (prevProps.activeTab !== this.props.activeTab) {
      const active = normalizePopupTab(this.props.activeTab)
      const index = Math.max(0, POPUP_TABS.findIndex(tab => tab.id === active))
      if (index !== this.state.focusedIndex) {
        this.setState({ focusedIndex: index })
      }
    }
  }

  focusTab(index) {
    const tab = POPUP_TABS[index]
    if (!tab) return
    let node = this.tabRefs[index]
    try {
      if (node && typeof node.focus !== 'function') {
        node = node.findDOMNode ? node.findDOMNode() : null
      }
      if (!node && typeof document !== 'undefined') {
        node = document.getElementById(`popup-tab-${tab.id}`)
      }
      if (node && typeof node.focus === 'function') node.focus()
    } catch (e) {}
  }

  handleFocus = index => {
    if (index !== this.state.focusedIndex) this.setState({ focusedIndex: index })
  }

  handleKeyDown = (event, index) => {
    const key = event && event.key
    if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
      if (event && event.preventDefault) event.preventDefault()
      const tab = POPUP_TABS[index]
      if (tab && this.props.onChange) this.props.onChange(tab.id)
      return
    }

    const nextIndex = nextPopupTabIndex(index, key, POPUP_TABS.length)
    if (nextIndex === null) return
    if (event && event.preventDefault) event.preventDefault()
    this.setState({ focusedIndex: nextIndex }, () => this.focusTab(nextIndex))
  }

  handleClick = id => {
    if (this.props.onChange) this.props.onChange(id)
  }

  render() {
    const active = normalizePopupTab(this.props.activeTab)
    const focusIndex = this.state.focusedIndex

    return (
      <Menu
        tabular
        className="popup-tabs"
        role="tablist"
        aria-label="Bandwidth Hero sections"
      >
        {POPUP_TABS.map((tab, index) => (
          <Menu.Item
            key={tab.id}
            data-tab={tab.id}
            title={tab.label}
            role="tab"
            id={`popup-tab-${tab.id}`}
            aria-controls={`popup-panel-${tab.id}`}
            aria-selected={active === tab.id}
            active={active === tab.id}
            tabIndex={index === focusIndex ? 0 : -1}
            ref={node => {
              this.tabRefs[index] = node
            }}
            onFocus={() => this.handleFocus(index)}
            onClick={() => this.handleClick(tab.id)}
            onKeyDown={event => this.handleKeyDown(event, index)}
          >
            {tab.label}
          </Menu.Item>
        ))}
      </Menu>
    )
  }
}
