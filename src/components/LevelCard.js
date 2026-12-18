import React from 'react'
import Segmented from './Segmented'
import Switch from './Switch'

export const LEVELS = [
  { value: 80, label: 'Low' },
  { value: 60, label: 'Medium' },
  { value: 40, label: 'High' },
  { value: 20, label: 'Extreme' }
]

export default function LevelCard({
  compressionLevel,
  isWebpSupported,
  convertBw,
  relaxCsp,
  onLevelChange,
  onConvertBwChange,
  onRelaxCspChange
}) {
  const format = isWebpSupported ? 'WEBP' : 'JPG'
  const level = parseInt(compressionLevel, 10) || 40
  return (
    <section className="card tight" aria-labelledby="comp-h">
      <div className="card-head card-head-plain">
        <h2 id="comp-h" className="card-title">
          Compression level
        </h2>
        <span className="num muted">
          {format} quality {level}
        </span>
      </div>
      <Segmented labelledBy="comp-h" options={LEVELS} value={level} onChange={onLevelChange} />
      <div className="option">
        <div className="option-text">
          <span id="opt-bw" className="strong">
            Black and white
          </span>
          <span className="muted">Smallest files, no colour</span>
        </div>
        <Switch checked={!!convertBw} onChange={onConvertBwChange} labelledBy="opt-bw" />
      </div>
      <div className="option">
        <div className="option-text">
          <span id="opt-csp" className="strong">
            Show images on strict sites
          </span>
          <span className="muted">Removes the page security policy</span>
        </div>
        <Switch checked={!!relaxCsp} onChange={onRelaxCspChange} labelledBy="opt-csp" />
      </div>
    </section>
  )
}
