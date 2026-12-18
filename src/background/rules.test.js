import buildDynamicRules, { isProxying } from './rules'

const base = {
  enabled: true,
  proxyUrl: 'https://proxy.example.com/',
  convertBw: true,
  compressionLevel: 40,
  isWebpSupported: true,
  disabledHosts: [],
  siteRules: [],
  relaxCsp: true
}

const redirectOf = rules => rules.find(rule => rule.action.type === 'redirect')
const cspOf = rules => rules.find(rule => rule.action.type === 'modifyHeaders')

const anyUrl = '^https?://.*$'

describe('buildDynamicRules', () => {
  it('redirects images with the url parameter last and unencoded', () => {
    const redirect = redirectOf(buildDynamicRules(base))
    expect(redirect.action.redirect.regexSubstitution).toBe(
      'https://proxy.example.com/?jpeg=0&bw=1&l=40&url=\\0'
    )
    expect(redirect.condition.resourceTypes).toEqual(['image'])
  })

  it('appends to a proxy URL that already has a query', () => {
    const redirect = redirectOf(buildDynamicRules({ ...base, proxyUrl: 'https://p.io/?key=1' }))
    expect(redirect.action.redirect.regexSubstitution).toBe(
      'https://p.io/?key=1&jpeg=0&bw=1&l=40&url=\\0'
    )
  })

  it('never redirects the proxy itself', () => {
    const allowProxy = buildDynamicRules(base).find(
      rule => rule.action.type === 'allow' && rule.condition.regexFilter.startsWith('^https://proxy')
    )
    expect(allowProxy.priority).toBeGreaterThan(redirectOf(buildDynamicRules(base)).priority)
  })

  it('excludes domain site rules from redirect rule', () => {
    const state = {
      ...base,
      siteRules: [
        { value: 'news.example.org', scope: 'domain', added: 1000 },
        { value: 'bad-host', scope: 'host', added: 2000 } // invalid, should be filtered
      ]
    }
    const redirect = redirectOf(buildDynamicRules(state))
    expect(redirect.condition.excludedInitiatorDomains).toEqual(['news.example.org'])
    expect(redirect.condition.excludedRequestDomains).toEqual(['news.example.org'])
  })

  it('excludes host site rules via regex allow rules', () => {
    const state = {
      ...base,
      siteRules: [
        { value: 'news.example.org', scope: 'host', added: 1000 }
      ]
    }
    const rules = buildDynamicRules(state)
    
    // Should have regex allow rules for the host
    const hostAllowRules = rules.filter(
      r => r.id >= 1000 && r.id < 1002 && r.action.type === 'allow'
    )
    expect(hostAllowRules.length).toBe(2) // One for request domain, one for initiator
    
    // Check the regex filter - exact match with escaped host
    const regexRule = hostAllowRules.find(r => r.condition.regexFilter)
    expect(regexRule).toBeDefined()
    expect(regexRule.condition.regexFilter).toBe('^https?://news\\.example\\.org(:\\d+)?(/|$)')
    
    // Check the initiator domain rule
    const initiatorRule = hostAllowRules.find(r => r.condition.initiatorDomains)
    expect(initiatorRule).toBeDefined()
    expect(initiatorRule.condition.initiatorDomains).toEqual(['news.example.org'])
  })

  it('excludes both domain and host rules from redirect', () => {
    const state = {
      ...base,
      siteRules: [
        { value: 'example.com', scope: 'domain', added: 1000 },
        { value: 'sub.example.org', scope: 'host', added: 2000 }
      ]
    }
    const redirect = redirectOf(buildDynamicRules(state))
    
    // Domain rule should be in excluded domains
    expect(redirect.condition.excludedInitiatorDomains).toContain('example.com')
    expect(redirect.condition.excludedRequestDomains).toContain('example.com')
    
    // Host rule should have regex allow rules
    const rules = buildDynamicRules(state)
    const hostAllowRules = rules.filter(r => r.id >= 1000 && r.action.type === 'allow')
    expect(hostAllowRules.length).toBeGreaterThan(0)
  })

  it('ignores legacy disabledHosts (migrated to siteRules)', () => {
    const state = { ...base, disabledHosts: ['old.example.com'], siteRules: [] }
    const redirect = redirectOf(buildDynamicRules(state))
    expect(redirect.condition.excludedInitiatorDomains).toBeUndefined()
  })

  it('has unique rule ids', () => {
    const ids = buildDynamicRules(base).map(rule => rule.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('installs no redirect when disabled or unconfigured', () => {
    expect(redirectOf(buildDynamicRules({ ...base, enabled: false }))).toBeUndefined()
    expect(redirectOf(buildDynamicRules({ ...base, proxyUrl: '' }))).toBeUndefined()
    expect(
      isProxying({ ...base, proxyUrl: 'https://compressor.bandwidth-hero.com/' })
    ).toBe(false)
  })

  it('only removes CSP when relaxCsp is on and images are being compressed', () => {
    expect(cspOf(buildDynamicRules(base))).toBeDefined()
    expect(cspOf(buildDynamicRules({ ...base, relaxCsp: false }))).toBeUndefined()
    expect(cspOf(buildDynamicRules({ ...base, enabled: false }))).toBeUndefined()
    expect(cspOf(buildDynamicRules({ ...base, proxyUrl: '' }))).toBeUndefined()
    expect(buildDynamicRules({ ...base, enabled: false })).toEqual([])
  })

  it('keeps CSP on disabled sites (domain rules)', () => {
    const state = {
      ...base,
      siteRules: [
        { value: 'bank.example.com', scope: 'domain', added: 1000 }
      ]
    }
    const csp = cspOf(buildDynamicRules(state))
    expect(csp.condition.excludedRequestDomains).toContain('bank.example.com')
  })

  it('keeps CSP on disabled sites (host rules)', () => {
    const state = {
      ...base,
      siteRules: [
        { value: 'bank.example.com', scope: 'host', added: 1000 }
      ]
    }
    const csp = cspOf(buildDynamicRules(state))
    expect(csp.condition.excludedRequestDomains).toContain('bank.example.com')
  })

  it('lets the proxy fallback through so it cannot loop', () => {
    const rules = buildDynamicRules(base)
    const bypass = rules.find(
      rule => rule.action.type === 'allow' && rule.condition.regexFilter.includes('bh-bypass')
    )
    expect(bypass.priority).toBeGreaterThan(redirectOf(rules).priority)
    const re = new RegExp(bypass.condition.regexFilter)
    expect(re.test('https://a.b/c.png?x=1&bh-bypass=1')).toBe(true)
    expect(re.test('https://a.b/c.png?bh-bypass=1')).toBe(true)
    expect(re.test('https://a.b/c.png?bh-bypass=10')).toBe(false)
  })

  it('matches Firefox responsive images (imageset) when asked to', () => {
    const imageTypes = ['image', 'imageset']
    const rules = buildDynamicRules(base, imageTypes)
    rules
      .filter(rule => rule.id !== 2) // the CSP rule matches documents
      .forEach(rule => expect(rule.condition.resourceTypes).toEqual(imageTypes))
  })

  it('limits host allow rules to prevent DNR limit overflow', () => {
    // Create 600 host rules (more than MAX_REGEX_ALLOW_RULES of 400)
    const siteRules = Array.from({ length: 600 }, (_, i) => ({
      value: `host${i}.example.com`,
      scope: 'host',
      added: 1000 + i
    }))
    
    const rules = buildDynamicRules({ ...base, siteRules })
    
    // Only the first 400 hosts get rules, and only one of each pair is a regex rule
    const hostAllowRules = rules.filter(r => r.id >= 1000 && r.id < 2000)
    expect(hostAllowRules.length).toBe(800)
    expect(hostAllowRules.filter(r => r.condition.regexFilter).length).toBe(400)
  })
})
