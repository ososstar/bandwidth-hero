import { maskProxyUrl } from './maskProxyUrl'

describe('maskProxyUrl', () => {
  it('masks path segments while keeping scheme, host and port visible', () => {
    expect(maskProxyUrl('https://proxy.example.com/secret/path')).toBe(
      'https://proxy.example.com/••••/••••'
    )
    expect(maskProxyUrl('http://192.168.1.5:8080/abc')).toBe(
      'http://192.168.1.5:8080/••••'
    )
  })

  it('masks credentials, query and hash', () => {
    expect(
      maskProxyUrl('https://user:pass@proxy.example.com:8443/abc?token=1#frag')
    ).toBe('https://••••@proxy.example.com:8443/••••?••••#••••')
  })

  it('returns a URL without a secret path unchanged', () => {
    expect(maskProxyUrl('https://proxy.example.com/')).toBe('https://proxy.example.com/')
    expect(maskProxyUrl('https://proxy.example.com')).toBe('https://proxy.example.com')
  })

  it('reveals the raw URL when asked', () => {
    expect(maskProxyUrl('https://proxy.example.com/secret/path', true)).toBe(
      'https://proxy.example.com/secret/path'
    )
  })

  it('handles empty and invalid values', () => {
    expect(maskProxyUrl('')).toBe('')
    expect(maskProxyUrl('   ')).toBe('')
    expect(maskProxyUrl('not a url')).toBe('••••')
    expect(maskProxyUrl('ftp://proxy.example.com/secret')).toBe('••••')
  })
})
