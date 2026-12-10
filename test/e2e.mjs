// Headless end-to-end test of the MV3 Bandwidth Hero build.
// Usage: node test/e2e.mjs <extensionDir> <proxy-patch/params.js>  (Windows + Microsoft Edge)
// Runs Edge headless with a throwaway profile, a local mock page/image host and
// a mock proxy built on proxy-patch/, then kills Edge and deletes the profile.
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const [extDir, paramsPath] = process.argv.slice(2).map(p => path.resolve(p))
const params = createRequire(import.meta.url)(paramsPath)
const redirect = createRequire(import.meta.url)(path.join(path.dirname(paramsPath), 'redirect.js'))
const PORT = 18765
const CDP = 9445
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)
const log = { img: [], proxy: [] }
const sleep = ms => new Promise(r => setTimeout(r, ms))

const server = http.createServer((req, res) => {
  const host = (req.headers.host || '').split(':')[0]
  if (host === 'proxy.example') {
    const r = { originalUrl: req.url, params: {} }
    params(r, res, () => {
      log.proxy.push(r.params)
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
  if (host === 'img.example' || (host === '127.0.0.1' && req.url.endsWith('.png'))) {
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
    return res.end(
      '<!doctype html><title>t</title>' +
        src('/photo.png?w=800&h=600&l=5') +
        src('/a%20b.png') +
        src('/logo.svg') +
        src('/pixel.gif') +
        `<img src="http://127.0.0.1:${PORT}/local.png">` +
        src('/hotlink.png?sig=abc') +
        '<p id="done">ok</p>'
    )
  }
  res.writeHead(404).end()
})

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-e2e-'))
let edge
let failures = 0
const check = (name, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`)
}

async function cdpSession(wsUrl) {
  const ws = new WebSocket(wsUrl)
  await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = rej)))
  let id = 0
  const pending = new Map()
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) pending.get(m.id)(m), pending.delete(m.id)
  }
  const send = (method, params = {}) =>
    new Promise(res => {
      const i = ++id
      pending.set(i, res)
      ws.send(JSON.stringify({ id: i, method, params }))
    })
  const evaluate = async expression => {
    const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails))
    return m.result?.result?.value
  }
  return { send, evaluate, close: () => ws.close() }
}

const targets = async () => (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()

try {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r))
  edge = spawn(
    EDGE,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP}`,
      '--remote-debugging-address=127.0.0.1',
      `--user-data-dir=${profile}`,
      `--load-extension=${extDir}`,
      `--disable-extensions-except=${extDir}`,
      '--host-resolver-rules=MAP *.example 127.0.0.1',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank'
    ],
    { stdio: 'ignore' }
  )

  let sw
  for (let i = 0; i < 40 && !sw; i++) {
    await sleep(500)
    sw = (await targets().catch(() => [])).find(
      t => t.type === 'service_worker' && t.url.endsWith('background.bundle.js')
    )
  }
  check('service worker started', !!sw)
  if (!sw) throw new Error('no service worker')
  const bg = await cdpSession(sw.webSocketDebuggerUrl)
  await bg.send('Runtime.enable')
  for (let i = 0; i < 20; i++) {
    if (await bg.evaluate('typeof chrome !== "undefined" && !!chrome.storage').catch(() => false)) break
    await sleep(250)
  }

  await bg.evaluate(
    `chrome.storage.local.set({ enabled: true, proxyUrl: 'http://proxy.example:${PORT}/', convertBw: false, compressionLevel: 55 })`
  )
  await sleep(1000)
  const rules = await bg.evaluate('chrome.declarativeNetRequest.getDynamicRules()')
  const redirect = rules.find(r => r.action.type === 'redirect')
  check('dynamic rules installed', rules.length > 5, `${rules.length} rules`)
  check(
    'redirect target',
    redirect?.action.redirect.regexSubstitution === `http://proxy.example:${PORT}/?jpeg=0&bw=0&l=55&url=\\0`,
    redirect?.action.redirect.regexSubstitution
  )

  const page = (await targets()).find(t => t.type === 'page')
  const tab = await cdpSession(page.webSocketDebuggerUrl)
  await tab.send('Page.enable')
  await tab.send('Page.navigate', { url: `http://page.example:${PORT}/` })
  await sleep(3000)

  const imgs = await tab.evaluate(
    `[...document.images].map(i => ({ src: i.src, ok: i.complete && i.naturalWidth > 0 }))`
  )
  const urls = log.proxy.map(p => p.url)
  check(
    'query-string image proxied with full raw URL',
    urls.includes(`http://img.example:${PORT}/photo.png?w=800&h=600&l=5`),
    JSON.stringify(urls)
  )
  check('escaped path proxied', urls.includes(`http://img.example:${PORT}/a%20b.png`))
  check('settings forwarded', log.proxy.every(p => p.quality === 55 && p.grayscale === false && p.webp === true))
  check('svg not proxied', !urls.some(u => u.includes('.svg')) && log.img.includes('/logo.svg'))
  check('tracking pixel not proxied', !urls.some(u => u.includes('pixel')) && log.img.includes('/pixel.gif'))
  const hot = urls.filter(u => u.includes('hotlink')).length
  check('proxy 302 fallback: no redirect loop', hot === 1, `proxy saw hotlink ${hot}x`)
  check('proxy 302 fallback: original fetched', log.img.some(u => u.startsWith('/hotlink.png?sig=abc')), JSON.stringify(log.img))
  const proxied = () => log.proxy.filter(p => !p.url.includes('hotlink')).length
  check('private-network image not proxied', !urls.some(u => u.includes('127.0.0.1')) && log.img.includes('/local.png'))
  check('proxied images rendered despite page CSP', imgs.filter(i => i.ok).length === 6, JSON.stringify(imgs))

  await sleep(1500)
  const stats = await bg.evaluate('chrome.storage.local.get("statistics").then(s => s.statistics)')
  check('statistics recorded', stats?.filesProcessed === proxied() && stats?.bytesSaved === 700 * proxied(), JSON.stringify(stats))

  // Reload: still proxied (no lingering exemption, rules survive).
  log.proxy.length = 0
  await tab.send('Network.enable')
  await tab.send('Network.setCacheDisabled', { cacheDisabled: true })
  await tab.send('Page.navigate', { url: `http://page.example:${PORT}/?back` })
  await sleep(2500)
  check('second load proxied again', proxied() === 2, JSON.stringify(log.proxy.map(p => p.url)))

  // Disabling must remove the redirect.
  log.proxy.length = 0
  await bg.evaluate('chrome.storage.local.set({ enabled: false })')
  await sleep(1000)
  await tab.send('Page.navigate', { url: `http://page.example:${PORT}/?again` })
  await sleep(2500)
  check('disabled: nothing proxied', log.proxy.length === 0, JSON.stringify(log.proxy))

  tab.close()
  bg.close()
} catch (e) {
  failures++
  console.log('ERROR', e.message)
} finally {
  if (edge && edge.exitCode === null) {
    spawn('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' })
  }
  // Edge relaunches helper processes under the same profile; kill all of them.
  await sleep(1500)
  spawn('powershell', ['-NoProfile', '-c',
    `Get-CimInstance Win32_Process -Filter "name='msedge.exe'" | ? { $_.CommandLine -like '*${path.basename(profile)}*' } | % { Stop-Process -Id $_.ProcessId -Force }`],
    { stdio: 'ignore' }).on('exit', () => {})
  await sleep(3000)
  server.close()
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  console.log(failures ? `${failures} FAILED` : 'ALL PASSED')
  process.exit(failures ? 1 : 0)
}
