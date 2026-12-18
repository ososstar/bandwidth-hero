import React from 'react'
import { Segment, Button, Dropdown, Popup } from 'semantic-ui-react'
import parseUrl from '../utils/parseUrl'
import { matchingRule, registrableDomain } from '../utils/siteRules'

export default ({ siteRules = [], currentUrl, onSiteDisable, onSiteEnable, onSiteRuleAdd }) => {
  const { schema, hostname } = parseUrl(currentUrl)

  if (!/^https?:/i.test(schema)) return null

  if (!hostname) return null

  const lowerHostname = hostname.toLowerCase()
  const rd = registrableDomain(lowerHostname)
  
  // Check if any rule matches the current page
  const matchedRule = matchingRule(currentUrl, siteRules)
  
  if (matchedRule) {
    // Page is disabled - show enable button with info about which rule
    const ruleDescription = matchedRule.scope === 'domain' 
      ? `Disabled by domain rule ${matchedRule.value}`
      : `Disabled by host rule ${matchedRule.value}`
    
    return (
      <Segment attached>
        <Popup
          trigger={
            <Button 
              content={ruleDescription}
              onClick={() => onSiteRuleAdd && onSiteRuleAdd(matchedRule.value, matchedRule.scope, true)}
              basic 
              negative 
              fluid 
            />
          }
          content={`Click to re-enable compression for ${matchedRule.scope === 'domain' ? 'this domain and all subdomains' : 'this exact host'}`}
          position="top center"
        />
      </Segment>
    )
  } else {
    // Page is enabled - show split button with disable options
    return (
      <Segment attached>
        <Button.Group fluid>
          <Button
            content="Disable on this site"
            onClick={() => onSiteDisable && onSiteDisable()}
            basic 
            positive 
          />
          <Dropdown
            className="button icon"
            floating
            options={[
              {
                key: 'host',
                text: `Only ${hostname}`,
                value: 'host',
                onClick: () => onSiteRuleAdd && onSiteRuleAdd(lowerHostname, 'host')
              },
              {
                key: 'domain',
                text: `All of ${rd || hostname}`,
                value: 'domain',
                onClick: () => onSiteRuleAdd && onSiteRuleAdd(rd || lowerHostname, 'domain')
              }
            ]}
            trigger={null}
          />
        </Button.Group>
      </Segment>
    )
  }
}
