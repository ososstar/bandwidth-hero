/**
 * Drop-in replacement for src/redirect.js in ayastreb/bandwidth-hero-proxy.
 *
 * When the proxy can't fetch or compress an image it redirects the browser to
 * the original. The Manifest V3 extension can't remember which images it
 * already sent to the proxy, so the original URL is tagged with
 * `bh-bypass=1`; the extension never redirects URLs carrying that marker.
 * Without it the browser loops between the proxy and the image.
 */
const BYPASS_PARAM = 'bh-bypass=1'

function bypassUrl(url) {
  let href
  try {
    // Normalises spaces and other unsafe characters without double-encoding
    // escapes that are already in the raw URL.
    href = new URL(url).href
  } catch (e) {
    href = encodeURI(url)
  }

  const hashStart = href.indexOf('#')
  const base = hashStart === -1 ? href : href.slice(0, hashStart)
  const hash = hashStart === -1 ? '' : href.slice(hashStart)
  return base + (base.includes('?') ? '&' : '?') + BYPASS_PARAM + hash
}

function redirect(req, res) {
  if (res.headersSent) return

  res.setHeader('content-length', 0)
  res.removeHeader('cache-control')
  res.removeHeader('expires')
  res.removeHeader('date')
  res.removeHeader('etag')
  res.setHeader('location', bypassUrl(req.params.url))
  res.status(302).end()
}

module.exports = redirect
module.exports.bypassUrl = bypassUrl
module.exports.BYPASS_PARAM = BYPASS_PARAM
