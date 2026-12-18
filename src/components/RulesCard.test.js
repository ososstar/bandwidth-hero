import { parseManualRule, pendingSkippedHosts } from './RulesCard'
import { statusText, isHttpUrl } from './ServiceCard'

describe('RulesCard helpers', () => {
  it('parses manual input into host or domain rules', () => {
    expect(parseManualRule('https://Intranet.lan/path')).toEqual({ value: 'intranet.lan', scope: 'host' })
    expect(parseManualRule('*.example.co.uk')).toEqual({ value: 'example.co.uk', scope: 'domain' })
    expect(parseManualRule('not a host!')).toBeNull()
    expect(parseManualRule('')).toBeNull()
  })

  it('lists skipped hosts once and hides ones already covered by a rule', () => {
    const rules = [{ value: 'example.com', scope: 'domain', added: 1 }]
    const skipped = [{ host: 'a.example.com' }, { host: 'nas.local' }, { host: 'nas.local' }]
    expect(pendingSkippedHosts(skipped, rules)).toEqual(['nas.local'])
  })
})

describe('ServiceCard helpers', () => {
  it('words the proxy status line', () => {
    expect(statusText({ state: 'ok', label: 'OK', patch: 5 })).toBe('Connected \u00b7 proxy patch 5')
    expect(statusText({ state: 'unreachable', label: 'Unreachable', patch: null })).toBe('Unreachable')
    expect(statusText({ state: 'outdated', label: 'Needs proxy patch 5', patch: 3 })).toBe(
      'Needs proxy patch 5 \u00b7 found 3'
    )
  })

  it('accepts only full http(s) addresses', () => {
    expect(isHttpUrl('https://proxy.example/secret/')).toBe(true)
    expect(isHttpUrl('proxy.example')).toBe(false)
    expect(isHttpUrl('ftp://x.example')).toBe(false)
  })
})
