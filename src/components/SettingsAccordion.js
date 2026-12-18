import React from 'react'
import { Segment, Accordion, Icon } from 'semantic-ui-react'
import SiteRulesList from './SiteRulesList'
import CompressionSettings from './CompressionSettings'


export default ({
  siteRules,
  disabledHosts,
  convertBw,
  compressionLevel,
  onSiteRuleAdd,
  onSiteRuleRemove,
  convertBwOnChange,
  isWebpSupported,
  compressionLevelOnChange,
  relaxCsp,
  relaxCspOnChange
}) => {
  return (
    <Segment attached>
      <Accordion>
        <Accordion.Title>
          <Icon name="dropdown" />
          Manage site rules
        </Accordion.Title>
        <Accordion.Content>
          <SiteRulesList
            siteRules={siteRules}
            onAdd={onSiteRuleAdd}
            onRemove={onSiteRuleRemove}
          />
        </Accordion.Content>
        <Accordion.Title>
          <Icon name="dropdown" />
          Compression settings
        </Accordion.Title>
        <Accordion.Content>
          <CompressionSettings
            convertBw={convertBw}
            isWebpSupported={isWebpSupported}
            compressionLevel={compressionLevel}
            onConvertBwChange={convertBwOnChange}
            onCompressionLevelChange={compressionLevelOnChange}
            relaxCsp={relaxCsp}
            onRelaxCspChange={relaxCspOnChange}
          />
        </Accordion.Content>
      </Accordion>
    </Segment>
  )
}
