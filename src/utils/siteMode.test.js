import { applySiteMode, siteState, siteStrip, pageHostname, matchingRules } from './siteMode'

const HOST = 'news.example.co.uk'

describe('pageHostname', () => {
  it('returns the lowercase host for http(s) pages only', () => {
    expect(pageHostname('https://News.Example.co.uk/path')).toBe(HOST)
    expect(pageHostname('about:blank')).toBe('')
    expect(pageHostname('')).toBe('')
  })
})

describe('applySiteMode', () => {
  it('Skip host adds an exact host rule', () => {
    const next = applySiteMode([], HOST, 'host')
    expect(next.map(r => [r.value, r.scope])).toEqual([[HOST, 'host']])
    expect(siteState(HOST, next).mode).toBe('host')
  })

  it('Skip domain adds the registrable domain (public suffix aware)', () => {
    const next = applySiteMode([], HOST, 'domain')
    expect(next.map(r => [r.value, r.scope])).toEqual([['example.co.uk', 'domain']])
    expect(siteState(HOST, next)).toEqual({ mode: 'domain', value: 'example.co.uk' })
  })

  it('Skip domain replaces an existing host rule for the page', () => {
    const start = applySiteMode([], HOST, 'host')
    const next = applySiteMode(start, HOST, 'domain')
    expect(next.map(r => [r.value, r.scope])).toEqual([['example.co.uk', 'domain']])
  })

  it('Skip host replaces a matching domain rule', () => {
    const start = applySiteMode([], HOST, 'domain')
    const next = applySiteMode(start, HOST, 'host')
    expect(next.map(r => [r.value, r.scope])).toEqual([[HOST, 'host']])
  })

  it('Compress removes every matching rule and leaves unrelated ones', () => {
    const other = { value: 'other.example', scope: 'host', added: 1 }
    const start = applySiteMode(applySiteMode([other], HOST, 'host'), HOST, 'domain')
    const both = [...start, { value: HOST, scope: 'host', added: 2 }]
    expect(matchingRules(HOST, both)).toHaveLength(2)
    expect(applySiteMode(both, HOST, 'on')).toEqual([other])
  })

  it('keeps an already matching parent domain rule when choosing Skip domain again', () => {
    const rules = [{ value: 'example.co.uk', scope: 'domain', added: 1 }]
    const next = applySiteMode(rules, HOST, 'domain')
    expect(next).toEqual(rules)
  })

  it('does nothing without a host', () => {
    const rules = [{ value: 'a.example', scope: 'host', added: 1 }]
    expect(applySiteMode(rules, '', 'host')).toBe(rules)
  })
})

describe('siteStrip', () => {
  const strip = props => siteStrip({ hostname: HOST, ...props })

  it('Compress: nothing covered, neutral address', () => {
    const s = strip({ mode: 'on' })
    expect(s).toMatchObject({
      prefix: 'news.',
      core: 'example.co.uk',
      prefixCover: 'none',
      coreCover: 'none',
      wildcard: false,
      ruleScope: null,
      text: 'Images here are compressed',
      warn: false,
      preview: false
    })
  })

  it('Compress keeps the amber fallback note', () => {
    expect(strip({ mode: 'on', fallbackCount: 4 })).toMatchObject({
      text: '4 images here loaded from the original',
      warn: true
    })
    expect(strip({ mode: 'on', fallbackCount: 1 }).text).toBe('1 image here loaded from the original')
  })

  it('Skip host covers the whole host', () => {
    expect(strip({ mode: 'host', value: HOST })).toMatchObject({
      prefixCover: 'full',
      coreCover: 'full',
      wildcard: false,
      ruleScope: 'host',
      ruleLabel: 'Host',
      ruleValue: HOST,
      text: 'Only this exact site is skipped'
    })
  })

  it('Skip domain covers the domain and tints the subdomain, with a wildcard', () => {
    expect(strip({ mode: 'domain', value: 'example.co.uk' })).toMatchObject({
      prefix: 'news.',
      core: 'example.co.uk',
      prefixCover: 'light',
      coreCover: 'full',
      wildcard: true,
      ruleScope: 'domain',
      ruleLabel: 'Domain',
      ruleValue: 'example.co.uk',
      text: 'This site and every subdomain are skipped'
    })
  })

  it('shows the value of an existing broader rule', () => {
    const s = siteStrip({ hostname: 'a.b.example.com', mode: 'domain', value: 'b.example.com' })
    expect(s).toMatchObject({
      prefix: 'a.',
      core: 'b.example.com',
      ruleValue: 'b.example.com',
      text: 'Skipped by an existing rule for b.example.com and its subdomains'
    })
  })

  it('handles a host without a subdomain', () => {
    const base = { hostname: 'example.com' }
    expect(siteStrip({ ...base, mode: 'on' })).toMatchObject({ prefix: '', core: 'example.com' })
    expect(siteStrip({ ...base, mode: 'host', value: 'example.com' }).text).toBe(
      'Only example.com is skipped, not its subdomains'
    )
    expect(siteStrip({ ...base, mode: 'domain', value: 'example.com' })).toMatchObject({
      prefix: '',
      wildcard: true,
      ruleValue: 'example.com',
      text: 'example.com and its subdomains are skipped'
    })
  })

  it('previews another option without using the saved rule value', () => {
    const s = strip({ mode: 'domain', value: 'example.co.uk', preview: 'host', fallbackCount: 3 })
    expect(s).toMatchObject({
      preview: true,
      mode: 'host',
      ruleValue: HOST,
      text: 'Preview: only this exact site is skipped'
    })
    const c = strip({ mode: 'host', value: HOST, preview: 'on', fallbackCount: 3 })
    expect(c).toMatchObject({ preview: true, warn: false, text: 'Preview: images here are compressed' })
  })

  it('previewing the current option is not a preview', () => {
    expect(strip({ mode: 'host', value: HOST, preview: 'host' }).preview).toBe(false)
  })
})
