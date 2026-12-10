/**
 * Drop-in replacement for src/params.js in ayastreb/bandwidth-hero-proxy.
 *
 * The Manifest V3 extension redirects images with declarativeNetRequest, which
 * cannot percent-encode the image URL. It therefore always sends `url` as the
 * LAST parameter, unencoded:
 *
 *   /?jpeg=0&bw=1&l=40&url=https://cdn.site/a.png?w=800&h=600
 *
 * Everything after the first `url=` is the image URL. Express' req.query would
 * split it at `&`, so the raw request URL is parsed instead. Percent-encoded
 * URLs from the old Manifest V2 extension keep working.
 */
const DEFAULT_QUALITY = 40

function parseRequest(rawUrl) {
  const queryStart = rawUrl.indexOf('?')
  const query = queryStart === -1 ? '' : rawUrl.slice(queryStart + 1)

  const match = /(^|&)url=/.exec(query)
  if (!match) return { url: '', settings: new URLSearchParams(query) }

  const before = query.slice(0, match.index)
  let url = query.slice(match.index + match[0].length)
  let after = ''

  // Old extension: url=https%3A%2F%2F...&jpeg=0&bw=1&l=40 (encoded, not last)
  if (/^https?%3A/i.test(url)) {
    const end = url.indexOf('&')
    if (end !== -1) {
      after = url.slice(end + 1)
      url = url.slice(0, end)
    }
    try {
      url = decodeURIComponent(url)
    } catch (e) {
      url = ''
    }
  }

  const settings = new URLSearchParams([before, after].filter(Boolean).join('&'))
  return { url, settings }
}

function params(req, res, next) {
  const { url, settings } = parseRequest(req.originalUrl || req.url)
  if (!url) return res.end('bandwidth-hero-proxy')

  req.params.url = url.replace(/http:\/\/1\.1\.\d\.\d\/bmi\/(https?:\/\/)?/i, 'http://')
  req.params.webp = !settings.get('jpeg') || settings.get('jpeg') === '0'
  req.params.grayscale = settings.get('bw') !== '0'
  req.params.quality = parseInt(settings.get('l'), 10) || DEFAULT_QUALITY

  next()
}

module.exports = params
module.exports.parseRequest = parseRequest
