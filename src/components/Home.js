import React from 'react'
import UsageStatistic from './UsageStatistic'
import DisableButton from './DisableButton'
import SettingsAccordion from './SettingsAccordion'


export default ({
  statistics,
  siteRules,
  disabledHosts,
  currentUrl,
  compressionLevel,
  convertBw,
  onSiteDisable,
  onSiteEnable,
  onSiteRuleAdd,
  onSiteRuleRemove,
  convertBwOnChange,
  isWebpSupported,
  compressionLevelOnChange,
  relaxCsp,
  relaxCspOnChange
}) => (
  <div>
    <UsageStatistic
      filesProcessed={statistics.filesProcessed}
      bytesProcessed={statistics.bytesProcessed}
      bytesSaved={statistics.bytesSaved}
    />
    <DisableButton
      siteRules={siteRules}
      currentUrl={currentUrl}
      onSiteDisable={onSiteDisable}
      onSiteEnable={onSiteEnable}
      onSiteRuleAdd={onSiteRuleAdd}
    />
    <SettingsAccordion
      siteRules={siteRules}
      disabledHosts={disabledHosts}
      convertBw={convertBw}
      isWebpSupported={isWebpSupported}
      compressionLevel={compressionLevel}
      onSiteRuleAdd={onSiteRuleAdd}
      onSiteRuleRemove={onSiteRuleRemove}
      convertBwOnChange={convertBwOnChange}
      compressionLevelOnChange={compressionLevelOnChange}
      relaxCsp={relaxCsp}
      relaxCspOnChange={relaxCspOnChange}
    />
  </div>
)
