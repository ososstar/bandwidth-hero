import React from 'react'
import { Button, Input } from 'semantic-ui-react'
import { maskProxyUrl } from '../utils/maskProxyUrl'
import { checkProxyStatus } from '../utils/proxyStatus'

export default class ServicePanel extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      revealProxyUrl: false,
      proxyStatus: { state: 'idle', label: 'Not checked', patch: null }
    }
    this.checkId = 0
    this.mounted = false
  }

  componentDidMount() {
    this.mounted = true
    this.refreshStatus()
  }

  componentDidUpdate(prevProps) {
    if (prevProps.proxyUrl !== this.props.proxyUrl) {
      this.refreshStatus()
    }
  }

  componentWillUnmount() {
    this.mounted = false
  }

  refreshStatus = () => {
    const { proxyUrl } = this.props
    const checkId = ++this.checkId

    if (!proxyUrl || !String(proxyUrl).trim()) {
      this.setState({ proxyStatus: { state: 'unconfigured', label: 'Not configured', patch: null } })
      return
    }

    this.setState({ proxyStatus: { state: 'checking', label: 'Checking...', patch: null } })
    checkProxyStatus(proxyUrl)
      .then(result => {
        if (!this.mounted || checkId !== this.checkId) return
        this.setState({ proxyStatus: result })
      })
      .catch(() => {
        if (!this.mounted || checkId !== this.checkId) return
        this.setState({ proxyStatus: { state: 'unreachable', label: 'Unreachable', patch: null } })
      })
  }

  openSetup = () => {
    try {
      const url =
        chrome.runtime && typeof chrome.runtime.getURL === 'function'
          ? chrome.runtime.getURL('setup.html')
          : 'setup.html'
      chrome.tabs.create({ url })
    } catch (e) {}
  }

  render() {
    const { proxyUrl, onResetStatistics } = this.props
    const { revealProxyUrl, proxyStatus } = this.state
    const displayUrl = maskProxyUrl(proxyUrl, revealProxyUrl)
    const hasProxy = !!(proxyUrl && String(proxyUrl).trim())

    return (
      <div className="popup-panel service-panel">
        <div className="setting-block service-url-block">
          <div className="setting-line">
            <span className="setting-label" title="Compression service URL">
              Service URL
            </span>
          </div>
          <div className="service-url-row">
            <Input
              className="service-url-input"
              fluid
              readOnly
              value={displayUrl}
              placeholder="No compression service configured"
              title={displayUrl || 'No compression service configured'}
              aria-label="Proxy URL"
            />
            <Button
              type="button"
              className="secret-toggle"
              basic
              icon={revealProxyUrl ? 'eye slash' : 'eye'}
              aria-label={revealProxyUrl ? 'Hide service URL' : 'Show service URL'}
              title={revealProxyUrl ? 'Hide service URL' : 'Show service URL'}
              disabled={!hasProxy}
              onClick={() => this.setState({ revealProxyUrl: !revealProxyUrl })}
            />
          </div>
          <div
            className="setting-hint"
            title={
              hasProxy
                ? 'The secret path is masked. Use the eye button to reveal it.'
                : 'Configure a compression service to start saving data.'
            }
          >
            {hasProxy
              ? 'The secret path is masked. Use the eye button to reveal it.'
              : 'Configure a compression service to start saving data.'}
          </div>
        </div>

        <div className="setting-block service-status-block">
          <div className="setting-line">
            <span className="setting-label" title="Connection status">
              Connection
            </span>
          </div>
          <div className="service-status-row">
            <div
              className={`service-status service-status-${proxyStatus.state}`}
              title={proxyStatus.label}
            >
              <span className="status-dot" />
              <span className="status-label" title={proxyStatus.label}>
                {proxyStatus.label}
              </span>
            </div>
            <Button
              type="button"
              className="service-retry"
              basic
              size="mini"
              content="Retry"
              title="Check the compression service again"
              loading={proxyStatus.state === 'checking'}
              disabled={!hasProxy || proxyStatus.state === 'checking'}
              onClick={this.refreshStatus}
            />
          </div>
          <div
            className="setting-hint"
            title="Checks the proxy base URL for an x-bh-patch response header of at least 5."
          >
            Checks the proxy base URL for an x-bh-patch response header of at least 5.
          </div>
        </div>

        <div className="service-actions">
          <Button
            type="button"
            basic
            icon="setting"
            content="Configure..."
            title="Open the compression service setup page"
            onClick={this.openSetup}
          />
          <Button
            type="button"
            basic
            negative
            icon="refresh"
            content="Reset statistics"
            title="Reset all saved statistics, including fallbacks"
            onClick={onResetStatistics || (() => {})}
          />
        </div>
      </div>
    )
  }
}
