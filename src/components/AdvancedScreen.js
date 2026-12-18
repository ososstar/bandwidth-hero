import React from 'react'
import logo from '../assets/icon-256.png'
import LevelCard from './LevelCard'
import RulesCard from './RulesCard'
import ServiceCard from './ServiceCard'

export default function AdvancedScreen({
  onBack,
  compressionLevel,
  isWebpSupported,
  convertBw,
  relaxCsp,
  siteRules,
  skippedHosts,
  proxyUrl,
  onLevelChange,
  onConvertBwChange,
  onRelaxCspChange,
  onRuleAdd,
  onRuleRemove,
  onProxySave
}) {
  return (
    <div className="screen screen-advanced">
      <header className="top top-advanced">
        <button type="button" className="btn-icon back" aria-label="Back" onClick={onBack}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M10 3L5 8l5 5"
              fill="none"
              stroke="#111111"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <img src={logo} alt="" width="24" height="24" className="logo-small" />
        <h1 className="serif screen-title">Advanced settings</h1>
      </header>
      <div className="body body-advanced">
        <LevelCard
          compressionLevel={compressionLevel}
          isWebpSupported={isWebpSupported}
          convertBw={convertBw}
          relaxCsp={relaxCsp}
          onLevelChange={onLevelChange}
          onConvertBwChange={onConvertBwChange}
          onRelaxCspChange={onRelaxCspChange}
        />
        <RulesCard
          siteRules={siteRules}
          skippedHosts={skippedHosts}
          onAdd={onRuleAdd}
          onRemove={onRuleRemove}
        />
        <ServiceCard proxyUrl={proxyUrl} onSave={onProxySave} />
      </div>
    </div>
  )
}
