import { applySiteMode, siteState, siteHint, pageHostname, matchingRules } from './siteMode'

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

describe('siteHint', () => {
  it('describes each option', () => {
    expect(siteHint({ mode: 'host', hostname: HOST })).toEqual({
      text: `Off for ${HOST} only`,
      warn: false
    })
    expect(siteHint({ mode: 'domain', value: 'example.co.uk' }).text).toBe(
      'Off for example.co.uk and its subdomains'
    )
  })

  it('warns in amber only when images fell back', () => {
    expect(siteHint({ mode: 'on', fallbackCount: 4 })).toEqual({
      text: '4 images here loaded from the original',
      warn: true
    })
    expect(siteHint({ mode: 'on', fallbackCount: 1 }).text).toBe(
      '1 image here loaded from the original'
    )
    expect(siteHint({ mode: 'on', fallbackCount: 0 }).warn).toBe(false)
  })
})
