import buildDynamicRules, { isProxying } from './rules'

const base = {
  enabled: true,
  proxyUrl: 'https://proxy.example.com/',
  convertBw: true,
  compressionLevel: 40,
  isWebpSupported: true,
  disabledHosts: [],
  relaxCsp: true
}

const redirectOf = rules => rules.find(rule => rule.action.type === 'redirect')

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

  it('excludes disabled sites', () => {
    const redirect = redirectOf(
      buildDynamicRules({ ...base, disabledHosts: ['news.example.org', 'bad host'] })
    )
    expect(redirect.condition.excludedInitiatorDomains).toEqual(['news.example.org'])
    expect(redirect.condition.excludedRequestDomains).toEqual(['news.example.org'])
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
    const cspOf = state => buildDynamicRules(state).find(rule => rule.action.type === 'modifyHeaders')
    expect(cspOf(base)).toBeDefined()
    expect(cspOf({ ...base, relaxCsp: false })).toBeUndefined()
    expect(cspOf({ ...base, enabled: false })).toBeUndefined()
    expect(cspOf({ ...base, proxyUrl: '' })).toBeUndefined()
    expect(buildDynamicRules({ ...base, enabled: false })).toEqual([])
  })

  it('keeps CSP on disabled sites', () => {
    const csp = buildDynamicRules({ ...base, disabledHosts: ['bank.example.com'] }).find(
      rule => rule.action.type === 'modifyHeaders'
    )
    expect(csp.condition.excludedRequestDomains).toEqual(['bank.example.com'])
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
})
