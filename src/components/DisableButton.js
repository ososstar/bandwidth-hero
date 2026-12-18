import React from 'react'
import { Button, Dropdown } from 'semantic-ui-react'
import parseUrl from '../utils/parseUrl'
import { matchingRule, registrableDomain } from '../utils/siteRules'

export default ({
  siteRules = [],
  currentUrl,
  onSiteDisable,
  onSiteEnable,
  onSiteRuleAdd,
  onSiteRuleRemove
}) => {
  const { schema, hostname } = parseUrl(currentUrl)

  if (!/^https?:/i.test(schema)) return null
  if (!hostname) return null

  const lowerHostname = hostname.toLowerCase()
  const rd = registrableDomain(lowerHostname) || lowerHostname
  const matchedRule = matchingRule(currentUrl, siteRules)

  if (matchedRule) {
    const ruleDescription =
      matchedRule.scope === 'domain'
        ? `Disabled by domain rule ${matchedRule.value}`
        : `Disabled by host rule ${matchedRule.value}`
    const enableSite = () => {
      if (onSiteRuleRemove) {
        onSiteRuleRemove(matchedRule.value, matchedRule.scope)
      } else if (onSiteEnable) {
        onSiteEnable()
      } else if (onSiteRuleAdd) {
        onSiteRuleAdd(matchedRule.value, matchedRule.scope, true)
      }
    }

    return (
      <div className="disable-area">
        <Button
          className="disable-main"
          content={ruleDescription}
          onClick={enableSite}
          basic
          negative
          fluid
          title={`${ruleDescription} — click to re-enable compression for ${
            matchedRule.scope === 'domain' ? 'this domain and all subdomains' : 'this exact host'
          }`}
        />
      </div>
    )
  }

  return (
    <div className="disable-area">
      <Button.Group fluid className="disable-split">
        <Button
          className="disable-main"
          content="Disable on this site"
          onClick={() => onSiteDisable && onSiteDisable()}
          basic
          positive
          title={`Disable compression on ${lowerHostname}`}
        />
        <Dropdown
          className="button icon disable-more"
          floating
          upward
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
          title="Choose host or domain scope"
        />
      </Button.Group>
    </div>
  )
}
