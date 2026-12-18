import React from 'react'
import Segmented from './Segmented'
import { SITE_MODES, siteState, siteStrip } from '../utils/siteMode'

const COVER = { full: ' addr-full', light: ' addr-light', none: '' }

function Address({ strip }) {
  const { prefix, core, wildcard, prefixCover, coreCover, preview } = strip
  // With a subdomain, its tint already shows it is covered; `*.news.` would misread as "under news."
  const lead = wildcard && !prefix ? '*.' : prefix
  return (
    <span className={`addr${preview ? ' addr-preview' : ''}`} title={`${prefix}${core}`}>
      {lead && <span className={`addr-part${COVER[prefixCover]}`}>{lead}</span>}
      <span className={`addr-part${COVER[coreCover]}`}>{core}</span>
    </span>
  )
}

export default class SiteCard extends React.Component {
  state = { preview: null }

  setPreview = preview => {
    if (preview !== this.state.preview) this.setState({ preview })
  }

  render() {
    const { hostname, siteRules, fallbackCount, onModeChange } = this.props
    const { mode, value } = siteState(hostname, siteRules)
    const strip = hostname
      ? siteStrip({ hostname, mode, value, fallbackCount, preview: this.state.preview })
      : null
    // What is actually saved (never the preview): read out by screen readers.
    const actual = hostname ? siteStrip({ hostname, mode, value, fallbackCount }) : null

    return (
      <section className="card site" aria-labelledby="site-h">
        <div className="site-head">
          <h2 id="site-h" className="card-title">
            This site
          </h2>
          {strip && (
            <span className={`site-rule${strip.preview ? ' site-rule-preview' : ''}`}>
              <span className="muted">{strip.ruleScope ? 'Rule ·' : 'No skip rule'}</span>
              {strip.ruleScope && (
                <span className={`tag tag-${strip.ruleScope}`}>{strip.ruleLabel}</span>
              )}
              {strip.ruleScope && (
                <span className="site-rule-value" title={strip.ruleValue}>
                  {strip.ruleValue}
                </span>
              )}
            </span>
          )}
        </div>
        <Segmented
          labelledBy="site-h"
          options={SITE_MODES}
          value={hostname ? mode : null}
          disabled={!hostname}
          onChange={next => {
            this.setPreview(null)
            onModeChange(next)
          }}
          onPreview={this.setPreview}
        />
        {strip ? (
          <div
            className={`site-strip site-strip-${strip.mode}`}
            key={`${mode}:${value}`}
          >
            <Address strip={strip} />
            <span
              className={`site-hint ${strip.warn ? 'warn' : 'muted'}`}
              title={strip.text}
            >
              {strip.text}
            </span>
          </div>
        ) : (
          <span className="site-hint muted">Open a website to change its setting</span>
        )}
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {actual
            ? `${actual.ruleScope ? `Rule: ${actual.ruleLabel} ${actual.ruleValue}. ` : 'No skip rule. '}${actual.text}`
            : ''}
        </span>
      </section>
    )
  }
}
