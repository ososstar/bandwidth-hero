// Mock page, image host and proxy shared by the Edge and Firefox e2e tests.
// The proxy is built on the real proxy-patch/ files.
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'

export const PORT = 18765
export const FAIL_NAMES = ['fail400', 'fail500', 'failhtml', 'failhung']

// `srcset: true` adds a responsive image, which Firefox requests as `imageset`.
export function createMockServer(paramsPath, { srcset = false } = {}) {
  const params = createRequire(import.meta.url)(paramsPath)
  const redirect = createRequire(import.meta.url)(path.join(path.dirname(paramsPath), 'redirect.js'))
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  )
  const log = { img: [], proxy: [] }

  const server = http.createServer((req, res) => {
    const host = (req.headers.host || '').split(':')[0]
    if (host === 'proxy.example') {
      const r = { originalUrl: req.url, params: {} }
      params(r, res, () => {
        const failName = FAIL_NAMES.find(name => r.params.url.includes('/' + name + '.png'))
        if (failName) r.params.failure = failName
        log.proxy.push(r.params)
        if (failName === 'fail400') {
          res.writeHead(400, { 'content-type': 'text/plain' })
          return res.end('Blocked URL')
        }
        if (failName === 'fail500') {
          res.writeHead(500, { 'content-type': 'text/plain' })
          return res.end('proxy error')
        }
        if (failName === 'failhtml') {
          res.writeHead(200, { 'content-type': 'text/html' })
          return res.end('<!doctype html><title>login</title>login required')
        }
        if (failName === 'failhung') {
          // Closed connection: simulates a hung/crashed proxy.
          return res.destroy()
        }
        if (r.params.url.includes('hotlink')) {
          // Stock proxy fallback when it can't fetch/compress: redirect.js
          // Express-like shim around the real proxy-patch/redirect.js
          res.status = code => ((res.statusCode = code), res)
          return redirect(r, res)
        }
        res.writeHead(200, {
          'content-type': 'image/png',
          'x-original-size': '1000',
          'x-bytes-saved': '700',
          'access-control-allow-origin': '*'
        })
        res.end(PNG)
      })
      return
    }
    if (
      host === 'img.example' ||
      FAIL_NAMES.some(name => host === name + '.example') ||
      (host === '127.0.0.1' && req.url.endsWith('.png'))
    ) {
      log.img.push(req.url)
      res.writeHead(200, { 'content-type': req.url.includes('.svg') ? 'image/svg+xml' : 'image/png' })
      return res.end(req.url.includes('.svg') ? '<svg xmlns="http://www.w3.org/2000/svg"/>' : PNG)
    }
    if (host === 'page.example') {
      res.writeHead(200, {
        'content-type': 'text/html',
        'content-security-policy': "img-src 'self' http://img.example:" + PORT
      })
      const src = p => `<img src="http://img.example:${PORT}${p}">`
      const failSrc = name => `<img src="http://${name}.example:${PORT}/${name}.png">`
      return res.end(
        '<!doctype html><title>t</title>' +
          src('/photo.png?w=800&h=600&l=5') +
          src('/a%20b.png') +
          src('/logo.svg') +
          src('/pixel.gif') +
          `<img src="http://127.0.0.1:${PORT}/local.png">` +
          src('/hotlink.png?sig=abc') +
          (srcset ? `<img srcset="http://img.example:${PORT}/responsive.png?w=480 1x">` : '') +
          FAIL_NAMES.map(failSrc).join('') +
          '<p id="done">ok</p>'
      )
    }
    res.writeHead(404).end()
  })
  return { server, log }
}
