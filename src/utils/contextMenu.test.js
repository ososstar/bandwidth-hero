import { contextMenuState, toggleSiteRule } from './contextMenu'

const rules = [
  { value: 'example.com', scope: 'domain', added: 1 },
  { value: 'www.example.com', scope: 'host', added: 2 },
  { value: 'other.test', scope: 'host', added: 3 }
]

describe('contextMenuState', () => {
  it('refreshes checked state from site rules and pause state', () => {
    expect(
      contextMenuState({
        currentUrl: 'https://www.example.com/page',
        siteRules: rules,
        paused: true
      })
    ).toEqual({
      hostname: 'www.example.com',
      domain: 'example.com',
      hostChecked: true,
      domainChecked: true,
      pauseChecked: true,
      canDisable: true
    })

    const sub = contextMenuState({
      currentUrl: 'https://sub.example.com/page',
      siteRules: rules
    })
    expect(sub.hostChecked).toBe(false)
    expect(sub.domainChecked).toBe(true)
    expect(sub.domain).toBe('example.com')
    expect(sub.pauseChecked).toBe(false)
  })

  it('only recognizes exact host rules and domain suffix rules', () => {
    expect(
      contextMenuState({
        currentUrl: 'https://news.example.com/',
        siteRules: [{ value: 'example.com', scope: 'host', added: 1 }]
      })
    ).toMatchObject({ hostChecked: false, domainChecked: false })

    expect(
      contextMenuState({
        currentUrl: 'https://www.example.com/',
        siteRules: rules.filter(rule => rule.scope === 'host')
      })
    ).toMatchObject({ hostChecked: true, domainChecked: false })
  })

  it('disables site items for non-http pages', () => {
    expect(
      contextMenuState({ currentUrl: 'chrome://extensions', siteRules: rules })
    ).toMatchObject({
      hostname: null,
      domain: null,
      hostChecked: false,
      domainChecked: false,
      canDisable: false
    })
  })
})

describe('toggleSiteRule', () => {
  it('adds and removes a host rule for the exact host', () => {
    const added = toggleSiteRule([], 'https://www.example.com/a.png', 'host')
    expect(added).toEqual([
      expect.objectContaining({ value: 'www.example.com', scope: 'host' })
    ])
    const removed = toggleSiteRule(added, 'https://www.example.com/b.png', 'host')
    expect(removed).toEqual([])
  })

  it('adds and removes the registrable domain rule', () => {
    const added = toggleSiteRule([], 'https://www.example.com/a.png', 'domain')
    expect(added).toEqual([
      expect.objectContaining({ value: 'example.com', scope: 'domain' })
    ])
    const removed = toggleSiteRule(added, 'https://sub.example.com/b.png', 'domain')
    expect(removed).toEqual([])
  })

  it('removes the existing matching domain rule from a subdomain', () => {
    const next = toggleSiteRule(rules, 'https://sub.example.com/a.png', 'domain')
    expect(next.some(rule => rule.value === 'example.com' && rule.scope === 'domain')).toBe(false)
    expect(next.some(rule => rule.value === 'www.example.com')).toBe(true)
  })

  it('does not mutate the original rules and ignores non-http pages', () => {
    const original = []
    toggleSiteRule(original, 'https://example.com/', 'host')
    expect(original).toEqual([])
    expect(toggleSiteRule(rules, 'file:///tmp/a.png', 'host')).toBeNull()
    expect(toggleSiteRule(rules, 'about:blank', 'domain')).toBeNull()
  })
})
