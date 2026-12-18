import React from 'react'
import { normalizeRuleValue } from '../utils/siteRules'
import { matchingRules } from '../utils/siteMode'

export const PAGE_SIZE = 3
export const CHIPS_SHOWN = 2

export function parseManualRule(input) {
  const raw = String(input || '').trim()
  const scope = /^\*\./.test(raw) ? 'domain' : 'host'
  const value = normalizeRuleValue(raw, scope)
  return value ? { value, scope } : null
}

export function pendingSkippedHosts(skippedHosts, siteRules) {
  const seen = {}
  const hosts = []
  ;(skippedHosts || []).forEach(entry => {
    const host = String((entry && entry.host) || entry || '').toLowerCase()
    if (!host || seen[host]) return
    seen[host] = true
    if (matchingRules(host, siteRules).length === 0) hosts.push(host)
  })
  return hosts
}

export default class RulesCard extends React.Component {
  state = { inputOpen: false, draft: '', error: '', page: 0, chipStart: 0 }

  toggleInput = () => {
    this.setState(prev => ({ inputOpen: !prev.inputOpen, draft: '', error: '' }))
  }

  submit = event => {
    if (event) event.preventDefault()
    const rule = parseManualRule(this.state.draft)
    if (!rule) {
      this.setState({ error: this.state.draft.trim() ? 'Invalid hostname or URL' : 'Enter a hostname' })
      return
    }
    const exists = (this.props.siteRules || []).some(
      r => r.value.toLowerCase() === rule.value && r.scope === rule.scope
    )
    if (exists) {
      this.setState({ error: 'This rule already exists' })
      return
    }
    this.props.onAdd(rule.value, rule.scope)
    this.setState({ inputOpen: false, draft: '', error: '' })
  }

  render() {
    const { siteRules, skippedHosts, onAdd, onRemove } = this.props
    const rules = siteRules || []
    const pages = Math.max(1, Math.ceil(rules.length / PAGE_SIZE))
    const page = Math.min(this.state.page, pages - 1)
    const rows = rules.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE)
    const pending = pendingSkippedHosts(skippedHosts, rules)
    const chipStart = pending.length ? this.state.chipStart % pending.length : 0
    const chips = []
    for (let i = 0; i < Math.min(CHIPS_SHOWN, pending.length); i++) {
      chips.push(pending[(chipStart + i) % pending.length])
    }
    const more = pending.length - chips.length
    const { inputOpen, draft, error } = this.state

    return (
      <section className="card tight rules" aria-labelledby="rules-h">
        <div className="card-head">
          <h2 id="rules-h" className="card-title">
            Compression off on <span className="num">{rules.length}</span>{' '}
            {rules.length === 1 ? 'site' : 'sites'}
          </h2>
          <button
            type="button"
            className="btn-text"
            aria-expanded={inputOpen ? 'true' : 'false'}
            onClick={this.toggleInput}
          >
            {inputOpen ? 'Cancel' : 'Add site\u2026'}
          </button>
        </div>
        {inputOpen && (
          <form className="add-row" onSubmit={this.submit}>
            <label htmlFor="add-site" className="sr-only">
              Host or domain
            </label>
            <input
              id="add-site"
              className="field"
              placeholder="intranet.lan or *.example.com"
              value={draft}
              spellCheck={false}
              autoFocus
              aria-invalid={error ? 'true' : 'false'}
              onChange={event => this.setState({ draft: event.target.value, error: '' })}
            />
            <button type="submit" className="btn-primary">
              Add
            </button>
          </form>
        )}
        {inputOpen && error && (
          <span className="field-error" role="alert">
            {error}
          </span>
        )}
        <ul className="rule-list">
          {rows.length === 0 && <li className="rule-empty muted">No sites turned off</li>}
          {rows.map(rule => (
            <li key={`${rule.scope}:${rule.value}`} className="rule-row">
              <span className="rule-value" title={rule.value}>
                {rule.value}
              </span>
              <span className={`tag tag-${rule.scope === 'domain' ? 'domain' : 'host'}`}>
                {rule.scope === 'domain' ? 'Domain' : 'Host'}
              </span>
              <button
                type="button"
                className="btn-icon"
                aria-label={`Remove ${rule.value}`}
                onClick={() => onRemove(rule.value, rule.scope)}
              >
                <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
        {pages > 1 && (
          <div className="pager">
            <button
              type="button"
              className="btn-icon"
              aria-label="Previous sites"
              disabled={page === 0}
              onClick={() => this.setState({ page: page - 1 })}
            >
              {'\u2039'}
            </button>
            <span className="num muted">
              {page * PAGE_SIZE + 1}&ndash;{Math.min(rules.length, (page + 1) * PAGE_SIZE)} of{' '}
              {rules.length}
            </span>
            <button
              type="button"
              className="btn-icon"
              aria-label="Next sites"
              disabled={page >= pages - 1}
              onClick={() => this.setState({ page: page + 1 })}
            >
              {'\u203a'}
            </button>
          </div>
        )}
        {!inputOpen && pending.length > 0 && (
          <div className="skipped">
            <span className="muted">Skipped automatically this session</span>
            <div className="chips">
              {chips.map(host => (
                <button
                  key={host}
                  type="button"
                  className="chip"
                  title={`Turn off compression for ${host}`}
                  onClick={() => onAdd(host, 'host')}
                >
                  <span aria-hidden="true">+</span>
                  <span className="chip-host">{host}</span>
                </button>
              ))}
              {more > 0 && (
                <button
                  type="button"
                  className="btn-text chip-more"
                  onClick={() => this.setState({ chipStart: chipStart + CHIPS_SHOWN })}
                >
                  +{more} more
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    )
  }
}
