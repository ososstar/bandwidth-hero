import React from 'react'
import ReactDOM from 'react-dom'
import Popup from './popup/'
import defaultState from './defaults'
import 'semantic-ui-css/semantic.css'
import './index.css'

chrome.storage.local.get(storedState => {
  const initialState = { ...defaultState, ...storedState }

  chrome.tabs.query({ currentWindow: true, active: true }, tabs => {
    const [activeTab] = tabs
    ReactDOM.render(
      <Popup
        currentUrl={activeTab && activeTab.url}
        tabId={activeTab && activeTab.id}
        {...initialState}
      />,
      document.getElementById('root')
    )
  })
})
