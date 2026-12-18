import React from 'react'
import { maskProxyUrl } from '../utils/maskProxyUrl'
import { checkProxyStatus } from '../utils/proxyStatus'

export function statusText(status) {
  if (!status) return ''
  if (status.state === 'ok') return `Connected \u00b7 proxy patch ${status.patch}`
  if (status.state === 'outdated') {
    return status.patch === null || status.patch === undefined
      ? status.label
      : `${status.label} \u00b7 found ${status.patch}`
  }
  return status.label
}

export function isHttpUrl(value) {
  try {
    const url = new URL(String(value || '').trim())
    return (url.protocol === 'http:' || url.protocol === 'https:') && !!url.host
  } catch (e) {
    return false
  }
}

export default class ServiceCard extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      draft: props.proxyUrl || '',
      reveal: false,
      error: '',
      status: { state: 'idle', label: 'Not checked', patch: null }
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
      if (this.state.draft === (prevProps.proxyUrl || '')) {
        this.setState({ draft: this.props.proxyUrl || '' })
      }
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
      this.setState({ status: { state: 'unconfigured', label: 'Not configured', patch: null } })
      return
    }
    this.setState({ status: { state: 'checking', label: 'Checking\u2026', patch: null } })
    checkProxyStatus(proxyUrl)
      .then(result => {
        if (this.mounted && checkId === this.checkId) this.setState({ status: result })
      })
      .catch(() => {
        if (this.mounted && checkId === this.checkId) {
          this.setState({ status: { state: 'unreachable', label: 'Unreachable', patch: null } })
        }
      })
  }

  save = event => {
    if (event) event.preventDefault()
    const value = this.state.draft.trim()
    if (value && !isHttpUrl(value)) {
      this.setState({ error: 'Enter a full http(s) address' })
      return
    }
    this.setState({ error: '' })
    if (value !== (this.props.proxyUrl || '')) this.props.onSave(value)
  }

  render() {
    const { proxyUrl } = this.props
    const { draft, reveal, error, status } = this.state
    const dirty = draft.trim() !== (proxyUrl || '')
    const shown = reveal ? draft : maskProxyUrl(draft)
    return (
      <section className="card tight" aria-labelledby="svc-h">
        <label id="svc-h" htmlFor="svc-url" className="card-title">
          Compression service
        </label>
        <form className="url-row" onSubmit={this.save}>
          <div className="url-field">
            <input
              id="svc-url"
              value={shown}
              readOnly={!reveal}
              spellCheck={false}
              placeholder="No compression service configured"
              title={shown}
              aria-invalid={error ? 'true' : 'false'}
              onChange={event => this.setState({ draft: event.target.value, error: '' })}
            />
            <button
              type="button"
              className="btn-icon"
              aria-label={reveal ? 'Hide secret' : 'Show secret'}
              aria-pressed={reveal ? 'true' : 'false'}
              onClick={() => this.setState({ reveal: !reveal })}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
                {reveal && <path d="M2 14L14 2" stroke="currentColor" strokeWidth="1.4" />}
              </svg>
            </button>
          </div>
          <button type="submit" className="btn-primary" disabled={!dirty}>
            Save
          </button>
        </form>
        <div className="status-row">
          <span className={`dot dot-${status.state}`} aria-hidden="true" />
          <span className="status-text" title={error || statusText(status)} role="status">
            {error || statusText(status)}
          </span>
          <button
            type="button"
            className="btn-text"
            disabled={!proxyUrl || status.state === 'checking'}
            onClick={this.refreshStatus}
          >
            Test again
          </button>
        </div>
      </section>
    )
  }
}
