// Headless end-to-end test of the MV3 Bandwidth Hero build.
// Usage: node test/e2e.mjs <extensionDir> <proxy-patch/params.js>  (Windows + Microsoft Edge)
// Runs Edge headless with a throwaway profile, a local mock page/image host and
// a mock proxy built on proxy-patch/, then kills Edge and deletes the profile.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { PORT, createMockServer, FAIL_NAMES } from './e2e-server.mjs'

const [extDir, paramsPath] = process.argv.slice(2).map(p => path.resolve(p))
const CDP = 9445
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const { server, log } = createMockServer(paramsPath)
const sleep = ms => new Promise(r => setTimeout(r, ms))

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

  let imgs = []
  for (let i = 0; i < 25; i++) {
    imgs = await tab.evaluate(
      `[...document.images].map(i => ({ src: i.src, ok: i.complete && i.naturalWidth > 0 }))`
    )
    if (Array.isArray(imgs) && imgs.length === 10 && imgs.every(i => i.ok)) break
    await sleep(200)
  }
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
  const proxied = () => log.proxy.filter(p => !p.url.includes('hotlink') && !p.failure).length
  check('private-network image not proxied', !urls.some(u => u.includes('127.0.0.1')) && log.img.includes('/local.png'))
  check('proxied images rendered despite page CSP', imgs.filter(i => i.ok).length === 10, JSON.stringify(imgs))

  const failureImgs = imgs.filter(i => FAIL_NAMES.some(name => i.src.includes('/' + name + '.png')))
  check(
    'proxy-failed images render from original',
    failureImgs.length === 4 && failureImgs.every(i => i.ok),
    JSON.stringify(failureImgs)
  )
  const failureOriginalFetches = FAIL_NAMES.map(
    name => log.img.filter(u => u === `/${name}.png`).length
  )
  check(
    'proxy-failed originals fetched bounded times',
    failureOriginalFetches.every(n => n >= 1 && n <= 2),
    JSON.stringify(failureOriginalFetches)
  )
  const failureProxyAttempts = FAIL_NAMES.map(
    name => log.proxy.filter(p => p.url.includes(`/${name}.png`)).length
  )
  check(
    'proxy-failed requests reached the proxy',
    failureProxyAttempts.every(n => n >= 1),
    JSON.stringify(failureProxyAttempts)
  )

  let stats
  for (let i = 0; i < 30; i++) {
    stats = await bg.evaluate('chrome.storage.local.get("statistics").then(s => s.statistics)')
    if (stats && stats.filesFallback === 4) break
    await sleep(200)
  }
  check('fallback statistics counted', stats?.filesFallback === 4, JSON.stringify(stats))
  check('statistics recorded', stats?.filesProcessed === proxied() && stats?.bytesSaved === 700 * proxied(), JSON.stringify(stats))

  const badge = await bg.evaluate(`chrome.tabs.query({}).then(tabs => {
    const t = tabs.find(t => (t.url || '').startsWith('http://page.example'))
    return t ? chrome.action.getBadgeText({ tabId: t.id }) : null
  })`)
  check('fallback badge count', badge === '4', JSON.stringify(badge))

  const skipped = await bg.evaluate(
    `chrome.storage.session.get('skippedHosts').then(s => s.skippedHosts)`
  )
  check(
    '400 host auto-skipped',
    Array.isArray(skipped) &&
      skipped.some(h => h.host === 'fail400.example' && h.reason && typeof h.at === 'number'),
    JSON.stringify(skipped)
  )

  // Reload: still proxied (no lingering exemption, rules survive).
  log.proxy.length = 0
  await tab.send('Network.enable')
  await tab.send('Network.setCacheDisabled', { cacheDisabled: true })
  await tab.send('Page.navigate', { url: `http://page.example:${PORT}/?back` })
  await sleep(2500)
  check('second load proxied again', proxied() === 2, JSON.stringify(log.proxy.map(p => p.url)))
  const badgeAfter = await bg.evaluate(`chrome.tabs.query({}).then(tabs => {
    const t = tabs.find(t => (t.url || '').startsWith('http://page.example'))
    return t ? chrome.action.getBadgeText({ tabId: t.id }) : null
  })`)
  check('badge reset on navigation', badgeAfter === '' || badgeAfter === '0', JSON.stringify(badgeAfter))

  // Test site rules: domain rule for 'example' should disable compression for all .example hosts
  log.proxy.length = 0
  log.img.length = 0
  await bg.evaluate('chrome.storage.local.set({ siteRules: [{ value: "example", scope: "domain", added: Date.now() }] })')
  await sleep(1000)
  await tab.send('Page.navigate', { url: `http://page.example:${PORT}/?domain-rule` })
  await sleep(3000)
  const domainRuleProxied = log.proxy.filter(p => !p.url.includes('hotlink')).length
  check('site rules: domain rule for example disables compression on subdomains', domainRuleProxied === 0, `${domainRuleProxied} images proxied, expected 0`)

  // Host rules match one exact hostname: a rule for a sibling host leaves
  // img.example compressed, a rule for img.example itself stops it.
  log.proxy.length = 0
  await bg.evaluate('chrome.storage.local.set({ siteRules: [{ value: "other.example", scope: "host", added: Date.now() }] })')
  await sleep(1000)
  await tab.send('Page.navigate', { url: `http://page.example:${PORT}/?host-rule-sibling` })
  await sleep(3000)
  const siblingProxied = log.proxy.filter(p => p.url.includes('img.example')).length
  check('site rules: host rule for a sibling host keeps img.example compressed', siblingProxied > 0, `${siblingProxied} img.example images proxied, expected >0`)

  log.proxy.length = 0
  await bg.evaluate('chrome.storage.local.set({ siteRules: [{ value: "img.example", scope: "host", added: Date.now() }] })')
  await sleep(1000)
  await tab.send('Page.navigate', { url: `http://page.example:${PORT}/?host-rule` })
  await sleep(3000)
  const hostProxied = log.proxy.filter(p => p.url.includes('img.example')).length
  check('site rules: host rule for img.example stops its images being proxied', hostProxied === 0, `${hostProxied} img.example images proxied, expected 0`)

  // Disabling must remove the redirect.
  log.proxy.length = 0
  await bg.evaluate('chrome.storage.local.set({ enabled: false, siteRules: [] })')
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
