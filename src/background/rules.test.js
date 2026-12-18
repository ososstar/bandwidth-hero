import buildDynamicRules, { isProxying, PRIVATE_NETWORK_URL } from './rules'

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

describe('PRIVATE_NETWORK_URL', () => {
  const re = new RegExp(PRIVATE_NETWORK_URL)

  it.each([
    'http://nas/a.jpg',
    'http://printer:8080/x.jpg',
    'https://cam.local:8443/x.png',
    'http://foo.lan/x',
    'http://foo.internal/x',
    'http://foo.intranet/x',
    'http://foo.home.arpa/x',
    'http://foo.localhost/x',
    'http://localhost/x',
    'http://127.0.0.1/x',
    'http://127.9.8.7/x',
    'http://10.1.2.3/x',
    'http://172.16.0.1/x',
    'http://172.31.255.255/x',
    'http://192.168.1.1/x',
    'http://169.254.1.1/x',
    'http://100.64.0.1/x',
    'http://100.100.1.1/x',
    'http://100.127.255.255/x',
    'http://[::1]/x',
    'http://[fd12::1]/x',
    'http://[fc00::]/x',
    'http://[fe80::1]/x',
    'http://[febf::1]/x'
  ])('matches %s', url => {
    expect(re.test(url)).toBe(true)
  })

  it.each([
    'https://example.com/',
    'https://100.200.1.1/',
    'https://100.128.0.1/',
    'https://172.32.0.1/',
    'https://192.169.0.1/',
    'https://localhost.evil.com/',
    'https://notlocal.com/',
    'https://foo.local.evil.com/',
    'https://cam.localhost.evil.org/'
  ])('does not match %s', url => {
    expect(re.test(url)).toBe(false)
  })

  it('stays well under DNR regex length limits and is RE2-compatible', () => {
    expect(PRIVATE_NETWORK_URL.length).toBeLessThan(2000)
    expect(PRIVATE_NETWORK_URL).not.toMatch(/\(\?[=!<]/)
  })
})
