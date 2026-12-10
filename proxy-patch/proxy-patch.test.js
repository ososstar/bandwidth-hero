const params = require('./params')
const { parseRequest } = params

describe('parseRequest', () => {
  it('reads a raw image URL sent last by the MV3 extension', () => {
    const { url, settings } = parseRequest(
      '/?jpeg=0&bw=1&l=40&url=https://cdn.site/a.png?w=800&h=600&l=5'
    )
    expect(url).toBe('https://cdn.site/a.png?w=800&h=600&l=5')
    expect(settings.get('l')).toBe('40')
    expect(settings.get('bw')).toBe('1')
  })

  it('still reads the encoded URL sent first by the MV2 extension', () => {
    const { url, settings } = parseRequest(
      '/?url=https%3A%2F%2Fcdn.site%2Fa.png%3Fw%3D800%26h%3D600&jpeg=1&bw=0&l=60'
    )
    expect(url).toBe('https://cdn.site/a.png?w=800&h=600')
    expect(settings.get('jpeg')).toBe('1')
    expect(settings.get('bw')).toBe('0')
    expect(settings.get('l')).toBe('60')
  })

  it('works when the proxy is mounted under a path', () => {
    const { url } = parseRequest('/compress?jpeg=0&bw=1&l=40&url=http://x.org/i.jpg')
    expect(url).toBe('http://x.org/i.jpg')
  })
})

describe('params middleware', () => {
  const run = rawUrl => {
    const req = { originalUrl: rawUrl, params: {} }
    const res = { end: jest.fn() }
    const next = jest.fn()
    params(req, res, next)
    return { req, res, next }
  }

  it('answers the extension health check when no url is given', () => {
    const { res, next } = run('/')
    expect(res.end).toHaveBeenCalledWith('bandwidth-hero-proxy')
    expect(next).not.toHaveBeenCalled()
  })

  it('sets compression options', () => {
    const { req, next } = run('/?jpeg=0&bw=0&l=55&url=https://a.b/c.png')
    expect(next).toHaveBeenCalled()
    expect(req.params).toEqual({
      url: 'https://a.b/c.png',
      webp: true,
      grayscale: false,
      quality: 55
    })
  })

  it('outputs jpeg when asked', () => {
    const { req } = run('/?jpeg=1&bw=1&l=40&url=https://a.b/c.png')
    expect(req.params.webp).toBe(false)
    expect(req.params.grayscale).toBe(true)
  })
})

describe('redirect fallback', () => {
  const { bypassUrl } = require('./redirect')

  it('marks the original URL so the extension lets it through', () => {
    expect(bypassUrl('https://a.b/c.png')).toBe('https://a.b/c.png?bh-bypass=1')
    expect(bypassUrl('https://a.b/c.png?w=1&h=2')).toBe('https://a.b/c.png?w=1&h=2&bh-bypass=1')
  })

  it('does not double-encode a raw URL', () => {
    expect(bypassUrl('https://a.b/a%20b.png')).toBe('https://a.b/a%20b.png?bh-bypass=1')
    expect(bypassUrl('https://a.b/a b.png')).toBe('https://a.b/a%20b.png?bh-bypass=1')
  })
})
