import {
  exactUrlFilter,
  extractOriginalUrl,
  wouldBeProxied,
  exactAllowRule,
  hostAllowRule,
  tabPauseRule,
  isPauseRule,
  createFallbackManager,
  evaluateProxyResponse,
  proxyUrlPattern,
  isProxyRequestUrl
} from './fallback'

const baseState = {
  enabled: true,
  proxyUrl: 'https://proxy.example.com/',
  convertBw: true,
  compressionLevel: 40,
  isWebpSupported: true,
  disabledHosts: [],
  relaxCsp: true
}

describe('exactUrlFilter', () => {
  it('uses an anchored urlFilter when every character is representable', () => {
    expect(exactUrlFilter('https://cdn.example.com/a.png?w=1&h=2#hero')).toEqual({
      urlFilter: '|https://cdn.example.com/a.png?w=1&h=2#hero|'
    })
  })

  it('falls back to an escaped regexFilter for wildcard, separator and anchor characters', () => {
    expect(exactUrlFilter('https://cdn.example.com/a*b.png')).toEqual({
      regexFilter: '^https://cdn\\.example\\.com/a\\*b\\.png$'
    })
    expect(exactUrlFilter('https://cdn.example.com/a^b.png')).toEqual({
      regexFilter: '^https://cdn\\.example\\.com/a\\^b\\.png$'
    })
    expect(exactUrlFilter('https://cdn.example.com/a|b.png')).toEqual({
      regexFilter: '^https://cdn\\.example\\.com/a\\|b\\.png$'
    })
  })

  it('falls back for spaces, unicode and other regex metacharacters', () => {
    expect(exactUrlFilter('https://cdn.example.com/a b.png')).toEqual({
      regexFilter: '^https://cdn\\.example\\.com/a b\\.png$'
    })
    expect(exactUrlFilter('https://cdn.example.com/café+1(2).png?x=1')).toEqual({
      regexFilter: '^https://cdn\\.example\\.com/café\\+1\\(2\\)\\.png\\?x=1$'
    })
    const filter = exactUrlFilter('https://cdn.example.com/a*b.png')
    expect(new RegExp(filter.regexFilter).test('https://cdn.example.com/a*b.png')).toBe(true)
    expect(new RegExp(filter.regexFilter).test('https://cdn.example.com/axb.png')).toBe(false)
  })
})

describe('extractOriginalUrl', () => {
  it('returns everything after the first raw url= parameter', () => {
    expect(
      extractOriginalUrl(
        'http://proxy.example:18765/?jpeg=0&bw=0&l=55&url=http://img.example:18765/photo.png?w=800&h=600'
      )
    ).toBe('http://img.example:18765/photo.png?w=800&h=600')
  })

  it('keeps a url= inside the original URL', () => {
    expect(
      extractOriginalUrl(
        'http://proxy.example/?jpeg=0&url=https://site.example/frame?url=https://other.example/x.png&x=1'
      )
    ).toBe('https://site.example/frame?url=https://other.example/x.png&x=1')
  })

  it('decodes the old percent-encoded parameter', () => {
    expect(
      extractOriginalUrl(
        'http://proxy.example/?url=https%3A%2F%2Fimg.example%2Fa.png%3Fw%3D1&jpeg=0&bw=1'
      )
    ).toBe('https://img.example/a.png?w=1')
  })

  it('returns an empty string when there is no url parameter', () => {
    expect(extractOriginalUrl('http://proxy.example/')).toBe('')
    expect(extractOriginalUrl('')).toBe('')
  })
})

describe('wouldBeProxied', () => {
  it('accepts public http(s) images when proxying is enabled', () => {
    expect(
      wouldBeProxied(baseState, 'https://cdn.example.com/a.png', 'https://site.example/page')
    ).toBe(true)
    expect(
      wouldBeProxied(baseState, 'https://100.200.1.1/a.png', 'https://site.example/page')
    ).toBe(true)
  })

  it('rejects disabled, unconfigured and legacy public proxy states', () => {
    expect(wouldBeProxied({ ...baseState, enabled: false }, 'https://cdn.example.com/a.png', '')).toBe(false)
    expect(wouldBeProxied({ ...baseState, proxyUrl: '' }, 'https://cdn.example.com/a.png', '')).toBe(false)
    expect(
      wouldBeProxied(
        { ...baseState, proxyUrl: 'https://compressor.bandwidth-hero.com/' },
        'https://cdn.example.com/a.png',
        ''
      )
    ).toBe(false)
  })

  it('rejects non-http URLs, proxy URLs, bypass URLs and non-compressible/tracking URLs', () => {
    expect(wouldBeProxied(baseState, 'data:image/png;base64,abc', '')).toBe(false)
    expect(wouldBeProxied(baseState, 'https://proxy.example.com/a.png', '')).toBe(false)
    expect(
      wouldBeProxied(baseState, 'https://cdn.example.com/a.png?x=1&bh-bypass=1', '')
    ).toBe(false)
    expect(wouldBeProxied(baseState, 'https://cdn.example.com/logo.svg', '')).toBe(false)
    expect(wouldBeProxied(baseState, 'https://cdn.example.com/favicon.ico', '')).toBe(false)
    expect(wouldBeProxied(baseState, 'https://ad-domain.com/pixel.jpg', '')).toBe(false)
    expect(wouldBeProxied(baseState, 'https://cdn.example.com/a.png', '')).toBe(true)
  })

  it('rejects widened private network hosts', () => {
    const privateUrls = [
      'http://nas/a.jpg',
      'http://printer:8080/x.jpg',
      'https://cam.local:8443/x.png',
      'http://box.lan/x.png',
      'http://git.internal/x.png',
      'http://intra.intranet/x.png',
      'http://router.home.arpa/x.png',
      'http://app.localhost/x.png',
      'http://100.100.1.1/',
      'http://169.254.10.1/x.png',
      'http://127.4.5.6/x.png',
      'http://[fd12::1]/x.png',
      'http://[fe80::1]/x.png'
    ]
    privateUrls.forEach(url => expect(wouldBeProxied(baseState, url, '')).toBe(false))
  })

  it('respects host and domain site rules for image and page', () => {
    const domainState = { ...baseState, siteRules: [{ value: 'example.com', scope: 'domain', added: 1 }] }
    expect(wouldBeProxied(domainState, 'https://cdn.example.com/a.png', 'https://site.other/page')).toBe(false)
    expect(wouldBeProxied(domainState, 'https://cdn.other.com/a.png', 'https://www.example.com/page')).toBe(false)
    expect(wouldBeProxied(domainState, 'https://cdn.other.com/a.png', 'https://site.other/page')).toBe(true)

    const hostState = { ...baseState, siteRules: [{ value: 'news.example.com', scope: 'host', added: 1 }] }
    expect(wouldBeProxied(hostState, 'https://news.example.com/a.png', 'https://site.other/page')).toBe(false)
    expect(wouldBeProxied(hostState, 'https://cdn.news.example.com/a.png', 'https://site.other/page')).toBe(true)
    expect(wouldBeProxied(hostState, 'https://cdn.example.com/a.png', 'https://example.com/page')).toBe(true)
  })
})

describe('rule builders and proxy failure classification', () => {
  it('builds exact and host allow rules at priority 3', () => {
    expect(exactAllowRule(10000, 'https://cdn.example.com/a.png', ['image', 'imageset'])).toEqual({
      id: 10000,
      priority: 3,
      action: { type: 'allow' },
      condition: { urlFilter: '|https://cdn.example.com/a.png|', resourceTypes: ['image', 'imageset'] }
    })
    expect(hostAllowRule(10001, 'cdn.example.com', ['image'])).toEqual({
      id: 10001,
      priority: 3,
      action: { type: 'allow' },
      condition: { requestDomains: ['cdn.example.com'], resourceTypes: ['image'] }
    })
    const pause = tabPauseRule(10002, 7, ['image', 'imageset'])
    expect(pause).toEqual({
      id: 10002,
      priority: 3,
      action: { type: 'allow' },
      condition: { tabIds: [7], resourceTypes: ['image', 'imageset'] }
    })
    expect(isPauseRule(pause)).toBe(true)
    expect(isPauseRule(exactAllowRule(1, 'https://a.example/x.png'))).toBe(false)
    expect(isPauseRule(hostAllowRule(1, 'a.example'))).toBe(false)
  })

  it('classifies proxy responses and network errors', () => {
    const headers = value => [{ name: 'Content-Type', value }]
    expect(evaluateProxyResponse({ statusCode: 400, responseHeaders: [] })).toMatchObject({
      failure: true,
      immediate: true
    })
    expect(evaluateProxyResponse({ statusCode: 500, responseHeaders: [] })).toMatchObject({
      failure: true,
      immediate: false
    })
    expect(
      evaluateProxyResponse({ statusCode: 200, responseHeaders: headers('text/html') })
    ).toMatchObject({ failure: true, immediate: false })
    expect(
      evaluateProxyResponse({ statusCode: 200, responseHeaders: headers('image/webp') })
    ).toMatchObject({ failure: false })
    expect(evaluateProxyResponse({ statusCode: 302, responseHeaders: [] })).toMatchObject({
      failure: false
    })
  })

  it('builds a webRequest match pattern without the unsupported port', () => {
    expect(proxyUrlPattern('http://proxy.example:18765/')).toBe('http://proxy.example/*')
    expect(proxyUrlPattern('http://proxy.example:18765')).toBe('http://proxy.example/*')
    expect(proxyUrlPattern('')).toBe('')
    expect(
      isProxyRequestUrl('http://proxy.example:18765/?url=http://a.b/x.png', 'http://proxy.example:18765/')
    ).toBe(true)
    expect(
      isProxyRequestUrl('http://proxy.example:9999/?url=http://a.b/x.png', 'http://proxy.example:18765/')
    ).toBe(false)
  })
})

describe('per-tab pause session rules', () => {
  function createMockChrome() {
    const sessionRules = []
    return {
      sessionRules,
      declarativeNetRequest: {
        getSessionRules: jest.fn(async () => sessionRules.slice()),
        updateSessionRules: jest.fn(async ({ removeRuleIds = [], addRules = [] }) => {
          removeRuleIds.forEach(id => {
            const index = sessionRules.findIndex(rule => rule.id === id)
            if (index !== -1) sessionRules.splice(index, 1)
          })
          addRules.forEach(rule => sessionRules.push(rule))
        })
      }
    }
  }

  it('adds, deduplicates, reports and clears pause rules per tab', async () => {
    const chrome = createMockChrome()
    const manager = createFallbackManager({
      chrome,
      getState: async () => baseState,
      onFallback: () => {},
      imageTypes: ['image', 'imageset']
    })

    expect(await manager.getTabPaused(5)).toBe(false)
    expect(await manager.setTabPause(5, true)).toBe(true)
    expect(await manager.getTabPaused(5)).toBe(true)
    expect(chrome.sessionRules).toEqual([
      {
        id: 10000,
        priority: 3,
        action: { type: 'allow' },
        condition: { tabIds: [5], resourceTypes: ['image', 'imageset'] }
      }
    ])

    // Setting the same pause twice must not create a duplicate rule.
    await manager.setTabPause(5, true)
    expect(chrome.sessionRules).toHaveLength(1)

    await manager.setTabPause(8, true)
    expect(chrome.sessionRules).toHaveLength(2)
    expect(await manager.clearTabPause(5)).toBe(true)
    expect(await manager.getTabPaused(5)).toBe(false)
    expect(await manager.getTabPaused(8)).toBe(true)
    expect(chrome.sessionRules.map(rule => rule.condition.tabIds[0])).toEqual([8])

    expect(await manager.setTabPause(8, false)).toBe(false)
    expect(chrome.sessionRules).toHaveLength(0)
  })
})
