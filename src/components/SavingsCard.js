import React from 'react'
import { computeSavings } from '../utils/savings'

export default function SavingsCard({ statistics, onReset }) {
  const s = computeSavings(statistics)
  const label = `Original ${s.originalText} compared with ${s.downloadedText} downloaded; ${s.savedText} saved`
  return (
    <section className="card savings" aria-labelledby="story-h">
      <div className="story">
        <h2 id="story-h" className="serif story-title">
          You saved <span className="accent">{s.savedText}</span> on images
        </h2>
        <p className="muted story-line">
          {s.original > 0
            ? `Pages sent ${s.originalText}. You downloaded only ${s.downloadedText}, ${s.percent}% less.`
            : 'No images compressed yet.'}
        </p>
      </div>
      <figure role="img" aria-label={label} className="bars">
        <div className="bar-row">
          <span className="muted">Original</span>
          <div className="bar bar-original" />
          <span className="num strong bar-value">{s.originalText}</span>
        </div>
        <div className="bar-row">
          <span className="muted">Downloaded</span>
          <div className="bar bar-downloaded">
            <div className="bar-fill" style={{ width: `${s.downloadedShare}%` }} />
            <span className="bar-saved">{s.saved > 0 ? 'saved' : ''}</span>
          </div>
          <span className="num strong bar-value">{s.downloadedText}</span>
        </div>
      </figure>
      <div className="savings-foot">
        <span className="num muted">
          {s.images.toLocaleString()} image{s.images === 1 ? '' : 's'} since the last reset
        </span>
        <button type="button" className="btn-text" onClick={onReset}>
          Reset
        </button>
      </div>
    </section>
  )
}
