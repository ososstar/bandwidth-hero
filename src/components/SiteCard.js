import React from 'react'
import Segmented from './Segmented'
import { SITE_MODES, siteState, siteHint } from '../utils/siteMode'
import { registrableDomain } from '../utils/siteRules'

export default function SiteCard({ hostname, siteRules, fallbackCount, onModeChange }) {
  const { mode, value } = siteState(hostname, siteRules)
  const hint = hostname
    ? siteHint({
        mode,
        value,
        hostname,
        domain: registrableDomain(hostname) || hostname,
        fallbackCount
      })
    : { text: 'Open a website to change its setting', warn: false }

  return (
    <section className="card site" aria-labelledby="site-h">
      <div className="site-head">
        <h2 id="site-h" className="card-title">
          This site
        </h2>
        <span className="muted site-host" title={hostname || 'No site'}>
          {hostname || 'No site'}
        </span>
      </div>
      <Segmented
        labelledBy="site-h"
        options={SITE_MODES}
        value={hostname ? mode : null}
        disabled={!hostname}
        onChange={next => onModeChange(next)}
      />
      <span className={`site-hint ${hint.warn ? 'warn' : 'muted'}`} title={hint.text}>
        {hint.text}
      </span>
    </section>
  )
}
