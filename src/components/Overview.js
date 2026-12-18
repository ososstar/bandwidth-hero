import React from 'react'
import { Segment } from 'semantic-ui-react'
import prettyBytes from 'pretty-bytes'
import DisableButton from './DisableButton'

function asNumber(value) {
  return typeof value === 'number' && isFinite(value) ? value : Number(value) || 0
}

export default function Overview({
  statistics = {},
  siteRules = [],
  currentUrl,
  onSiteDisable,
  onSiteEnable,
  onSiteRuleAdd,
  onSiteRuleRemove,
  onShowFallbacks
}) {
  const filesProcessed = asNumber(statistics.filesProcessed)
  const bytesProcessed = asNumber(statistics.bytesProcessed)
  const bytesSaved = asNumber(statistics.bytesSaved)
  const filesFallback = asNumber(statistics.filesFallback)

  const percent = bytesProcessed > 0 ? Math.round((bytesSaved / bytesProcessed) * 100) : 0
  const processedText = prettyBytes(bytesProcessed)
  const savedText = prettyBytes(bytesSaved)
  const processedCountText = filesProcessed.toLocaleString()
  const fallbackCountText = filesFallback.toLocaleString()

  const openFallbacks = () => {
    if (typeof onShowFallbacks === 'function') onShowFallbacks()
  }

  return (
    <div className="popup-panel overview-panel">
      <div className="stat-grid">
        <Segment className="stat-tile" title={`${processedCountText} images processed`}>
          <div className="stat-label">Images processed</div>
          <div className="stat-value" title={processedCountText}>
            {processedCountText}
          </div>
        </Segment>
        <Segment className="stat-tile" title={`${processedText} processed`}>
          <div className="stat-label">Data processed</div>
          <div className="stat-value" title={processedText}>
            {processedText}
          </div>
        </Segment>
        <Segment className="stat-tile" title={`${savedText} saved (${percent}%)`}>
          <div className="stat-label" title={`${savedText} saved (${percent}%)`}>
            Data saved · {percent}%
          </div>
          <div className="stat-value" title={savedText}>
            {savedText}
          </div>
        </Segment>
        <Segment
          className="stat-tile stat-tile-clickable"
          role="button"
          tabIndex={0}
          onClick={openFallbacks}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              openFallbacks()
            }
          }}
          title={`${fallbackCountText} fell back to original — show skipped hosts`}
        >
          <div className="stat-label">Fell back to original</div>
          <div className="stat-value" title={fallbackCountText}>
            {fallbackCountText}
          </div>
        </Segment>
      </div>
      <div className="overview-disable">
        <DisableButton
          siteRules={siteRules}
          currentUrl={currentUrl}
          onSiteDisable={onSiteDisable}
          onSiteEnable={onSiteEnable}
          onSiteRuleAdd={onSiteRuleAdd}
          onSiteRuleRemove={onSiteRuleRemove}
        />
      </div>
    </div>
  )
}
