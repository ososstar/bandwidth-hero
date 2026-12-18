import React from 'react'
import { Button, Checkbox } from 'semantic-ui-react'

const LEVELS = [
  { value: 80, name: 'Low' },
  { value: 60, name: 'Medium' },
  { value: 40, name: 'High' },
  { value: 20, name: 'Extreme' }
]

export default ({
  convertBw,
  compressionLevel,
  onConvertBwChange,
  onCompressionLevelChange,
  isWebpSupported,
  relaxCsp,
  onRelaxCspChange
}) => {
  const format = isWebpSupported ? 'WEBP' : 'JPG'
  const numericLevel = parseInt(compressionLevel, 10) || 40

  return (
    <div className="popup-panel compression-panel">
      <div className="setting-block">
        <div className="setting-line">
          <span className="setting-label" title={`Compression level (${format})`}>
            Compression level
          </span>
          <span className="format-badge" title={`Images are sent as ${format}`}>
            {format}
          </span>
        </div>
        <Button.Group className="level-group">
          {LEVELS.map(level => {
            const active = numericLevel === level.value
            const description = `${level.name} compression (${format} ${level.value})`
            return (
              <Button
                key={level.value}
                type="button"
                active={active}
                aria-pressed={active}
                className="level-option"
                title={description}
                onClick={() =>
                  onCompressionLevelChange && onCompressionLevelChange(null, { value: level.value })
                }
              >
                <span className="level-name">{level.name}</span>
                <span className="level-meta">
                  {level.value} · {format}
                </span>
              </Button>
            )
          })}
        </Button.Group>
        <div
          className="setting-hint"
          title="Lower quality saves more data. Applies to newly loaded images."
        >
          Lower quality saves more data. Applies to newly loaded images.
        </div>
      </div>

      <div className="setting-block">
        <div className="setting-line">
          <span className="setting-label" title="Convert to black and white">
            Black &amp; white
          </span>
          <Checkbox
            toggle
            checked={!!convertBw}
            onChange={onConvertBwChange || (() => {})}
            aria-label="Convert images to black and white"
            title="Convert images to black and white"
          />
        </div>
        <div
          className="setting-hint"
          title="Grayscale images compress smaller and save more data."
        >
          Grayscale images compress smaller and save more data.
        </div>
      </div>

      <div className="setting-block">
        <div className="setting-line">
          <span className="setting-label" title="Relax Content-Security-Policy">
            Relax Content-Security-Policy
          </span>
          <Checkbox
            toggle
            checked={!!relaxCsp}
            onChange={onRelaxCspChange || (() => {})}
            aria-label="Relax Content-Security-Policy for strict sites"
            title="Remove the page's Content-Security-Policy so proxied images load"
          />
        </div>
        <div
          className="setting-hint"
          title="Drops the page's Content-Security-Policy header so proxied images load on strict sites."
        >
          Drops the page&apos;s Content-Security-Policy header so proxied images load on strict sites.
        </div>
      </div>
    </div>
  )
}
