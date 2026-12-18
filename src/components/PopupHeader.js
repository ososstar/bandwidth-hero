import React from 'react'
import { Image, Checkbox } from 'semantic-ui-react'
import logo from '../assets/logo.png'
import parseUrl from '../utils/parseUrl'

function siteHostname(currentUrl) {
  if (!currentUrl) return ''
  try {
    const { schema, hostname } = parseUrl(currentUrl)
    if (!/^https?:/i.test(schema || '')) return ''
    return hostname || ''
  } catch (e) {
    return ''
  }
}

export default ({ enabled = true, onChange, currentUrl, fallbackCount = 0 }) => {
  const hostname = siteHostname(currentUrl)
  const count = Number(fallbackCount) || 0
  const fallbackLabel = count === 1 ? '1 fallback' : `${count} fallbacks`
  const hostTitle = hostname || 'Current page has no site host'

  return (
    <div className="popup-header">
      <Image src={logo} className="popup-logo" alt="Bandwidth Hero" />
      <Checkbox
        toggle
        className="header-toggle"
        checked={!!enabled}
        onChange={onChange || (() => {})}
        aria-label="Enable Bandwidth Hero"
        title="Enable or disable Bandwidth Hero globally"
      />
      <span className="header-host" title={hostTitle}>
        {hostname || 'No site'}
      </span>
      <span
        className="header-fallbacks"
        title={`${count} image${count === 1 ? '' : 's'} fell back to the original on this tab`}
      >
        {fallbackLabel}
      </span>
    </div>
  )
}
