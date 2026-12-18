import {
  REQUIRED_PROXY_PATCH,
  proxyBaseUrl,
  parsePatchHeader,
  evaluateProxyPatch,
  checkProxyStatus
} from './proxyStatus'

describe('proxy status helpers', () => {
  it('normalizes the proxy base URL', () => {
    expect(proxyBaseUrl('  https://proxy.example.com  ')).toBe('https://proxy.example.com/')
    expect(proxyBaseUrl('')).toBe('')
    expect(proxyBaseUrl('not a url')).toBe('not a url')
  })

  it('reads x-bh-patch from Headers, header arrays and plain objects', () => {
    const headers = { get: name => (name === 'x-bh-patch' ? '7' : null) }
    expect(parsePatchHeader(headers)).toBe(7)
    expect(parsePatchHeader([{ name: 'X-BH-Patch', value: '5' }])).toBe(5)
    expect(parsePatchHeader({ 'X-Bh-Patch': '12-extra' })).toBe(12)
    expect(parsePatchHeader({ 'content-type': 'text/html' })).toBeNull()
    expect(parsePatchHeader({ 'x-bh-patch': 'abc' })).toBeNull()
    expect(parsePatchHeader(null)).toBeNull()
  })

  it('classifies patch versions against the required minimum', () => {
    expect(REQUIRED_PROXY_PATCH).toBe(5)
    expect(evaluateProxyPatch(5)).toEqual({ state: 'ok', label: 'OK', patch: 5 })
    expect(evaluateProxyPatch(9)).toEqual({ state: 'ok', label: 'OK', patch: 9 })
    expect(evaluateProxyPatch(4)).toMatchObject({
      state: 'outdated',
      label: 'Needs proxy patch 5',
      patch: 4
    })
    expect(evaluateProxyPatch(null)).toMatchObject({
      state: 'outdated',
      label: 'Needs proxy patch 5',
      patch: null
    })
  })

  it('reports unconfigured, ok, outdated and unreachable states', async () => {
    expect(await checkProxyStatus('')).toMatchObject({ state: 'unconfigured' })

    const okFetch = jest.fn().mockResolvedValue({
      headers: { get: name => (name === 'x-bh-patch' ? '6' : null) }
    })
    expect(await checkProxyStatus('https://proxy.example.com/secret', okFetch)).toMatchObject({
      state: 'ok',
      label: 'OK',
      patch: 6
    })
    expect(okFetch).toHaveBeenCalledWith('https://proxy.example.com/secret', {
      method: 'GET',
      cache: 'no-store'
    })

    const oldFetch = jest.fn().mockResolvedValue({ headers: {} })
    expect(await checkProxyStatus('https://proxy.example.com', oldFetch)).toMatchObject({
      state: 'outdated',
      label: 'Needs proxy patch 5'
    })

    const failingFetch = jest.fn().mockRejectedValue(new Error('offline'))
    expect(await checkProxyStatus('https://proxy.example.com', failingFetch)).toMatchObject({
      state: 'unreachable',
      label: 'Unreachable'
    })
  })
})
