import React from 'react'
import logo from '../assets/icon-256.png'
import Switch from './Switch'
import SavingsCard from './SavingsCard'
import SiteCard from './SiteCard'

export default function MainScreen({
  enabled,
  onToggleEnabled,
  statistics,
  onResetStatistics,
  hostname,
  siteRules,
  fallbackCount,
  onSiteModeChange,
  onOpenAdvanced
}) {
  return (
    <div className="screen screen-main">
      <header className="top top-main">
        <img src={logo} alt="" width="32" height="32" className="logo" />
        <h1 className="serif wordmark">Bandwidth Hero</h1>
        <span className={`status ${enabled ? 'status-on' : 'muted'}`} id="power-status">
          {enabled ? 'On' : 'Paused'}
        </span>
        <Switch
          checked={enabled}
          onChange={onToggleEnabled}
          label="Compression on or off"
        />
      </header>
      <div className="body">
        <SavingsCard statistics={statistics} onReset={onResetStatistics} />
        <SiteCard
          hostname={hostname}
          siteRules={siteRules}
          fallbackCount={fallbackCount}
          onModeChange={onSiteModeChange}
        />
      </div>
      <button type="button" className="nav-link" onClick={onOpenAdvanced}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="2.5" fill="none" stroke="#475569" strokeWidth="1.5" />
          <path
            d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"
            stroke="#475569"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <span className="nav-label">Advanced settings</span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M6 3l5 5-5 5"
            fill="none"
            stroke="#475569"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  )
}
