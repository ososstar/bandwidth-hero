// Headless end-to-end test of the Firefox build (dist-firefox).
// Usage: node test/e2e-firefox.mjs <extensionDir> <proxy-patch/params.js>  (needs Firefox 140+)
// Runs Firefox headless with a throwaway profile over WebDriver BiDi, installs
// the extension temporarily, drives it against the same mock page/image host
// and proxy as the Edge test, then kills Firefox and deletes the profile.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { PORT, createMockServer, FAIL_NAMES } from './e2e-server.mjs'

const [extDir, paramsPath] = process.argv.slice(2).map(p => path.resolve(p))
const FIREFOX = process.env.FIREFOX_PATH || 'C:/Program Files/Mozilla Firefox/firefox.exe'
const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'))
const ADDON_ID = manifest.browser_specific_settings.gecko.id
// Pinning the internal UUID gives the extension a known moz-extension:// origin.
const EXT_UUID = randomUUID()
const EXT_ORIGIN = `moz-extension://${EXT_UUID}`
const { server, log } = createMockServer(paramsPath, { srcset: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-e2e-ff-'))
const prefs = {
  // *.example resolve to loopback, where the mock server listens.
  'network.dns.localDomains': [
    'page.example',
    'img.example',
    'proxy.example',
    ...FAIL_NAMES.map(name => `${name}.example`)
  ].join(','),
  'dom.security.https_first': false,
  'dom.security.https_only_mode': false,
  'extensions.webextensions.uuids': JSON.stringify({ [ADDON_ID]: EXT_UUID }),
  'browser.shell.checkDefaultBrowser': false,
  'datareporting.policy.dataSubmissionEnabled': false,
  'toolkit.telemetry.reportingpolicy.firstRun': false,
  'browser.aboutwelcome.enabled': false
}
fs.writeFileSync(
  path.join(profile, 'user.js'),
  Object.entries(prefs)
    .map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`)
    .join('\n')
)

let firefox
let failures = 0
const check = (name, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`)
}

async function bidiSession(url) {
  const ws = new WebSocket(url)
  await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = rej)))
  let id = 0
  const pending = new Map()
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) pending.get(m.id)(m), pending.delete(m.id)
  }
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const i = ++id
      pending.set(i, m => (m.type === 'error' ? rej(new Error(`${method}: ${m.error} ${m.message}`)) : res(m.result)))
      ws.send(JSON.stringify({ id: i, method, params }))
    })
  // Values cross as JSON so results don't need BiDi's remote-value decoding.
  const evaluate = async (context, expression) => {
    const r = await send('script.evaluate', {
      expression: `(async () => JSON.stringify(await (${expression})))()`,
      target: { context },
      awaitPromise: true
    })
    if (r.type === 'exception') throw new Error(r.exceptionDetails.text)
    return r.result.value === undefined ? undefined : JSON.parse(r.result.value)
  }
  return { send, evaluate, close: () => ws.close() }
}

try {
  // '::' accepts IPv4 too, whichever loopback address Firefox picks.
  await new Promise(r => server.listen(PORT, '::', r))
  firefox = spawn(
    FIREFOX,
    ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port=0', 'about:blank'],
    // Lets BiDi evaluate scripts in the extension's own pages.
    { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } }
  )

  // Port 0 lets Firefox pick a free port (Windows reserves ranges for Hyper-V);
  // it writes the one it chose into the profile.
  let bidi
  const portFile = path.join(profile, 'WebDriverBiDiServer.json')
  for (let i = 0; i < 40 && !bidi; i++) {
    await sleep(500)
    if (!fs.existsSync(portFile)) continue
    const { ws_port } = JSON.parse(fs.readFileSync(portFile, 'utf8'))
    bidi = await bidiSession(`ws://127.0.0.1:${ws_port}/session`).catch(() => null)
  }
  check('firefox remote agent started', !!bidi)
  if (!bidi) throw new Error('no WebDriver BiDi')
  await bidi.send('session.new', { capabilities: {} })

  const installed = await bidi.send('webExtension.install', { extensionData: { type: 'path', path: extDir } })
  check('extension installed', installed.extension === ADDON_ID, installed.extension)

  // BiDi can't navigate to moz-extension:// pages, but a fresh install opens
  // setup.html by itself. That tab gives the test access to the chrome.* APIs.
  let ext
  for (let i = 0; i < 20 && !ext; i++) {
    await sleep(500)
    const { contexts } = await bidi.send('browsingContext.getTree', {})
    ext = contexts.find(c => c.url.startsWith(`${EXT_ORIGIN}/setup.html`))?.context
  }
  check('setup page opened on install', !!ext)
  if (!ext) throw new Error('no extension page')
  check(
    'host access granted',
    await bidi.evaluate(ext, `chrome.permissions.contains({ origins: ['<all_urls>'] })`)
  )

  await bidi.evaluate(
    ext,
    `chrome.storage.local.set({ enabled: true, proxyUrl: 'http://proxy.example:${PORT}/', convertBw: false, compressionLevel: 55 })`
  )
  await sleep(1000)
  const rules = await bidi.evaluate(ext, 'chrome.declarativeNetRequest.getDynamicRules()')
  const redirect = rules.find(r => r.action.type === 'redirect')
  check('dynamic rules installed', rules.length > 5, `${rules.length} rules`)
  check(
    'redirect target',
    redirect?.action.redirect.regexSubstitution === `http://proxy.example:${PORT}/?jpeg=0&bw=0&l=55&url=\\0`,
    redirect?.action.redirect.regexSubstitution
  )

  const { context: tab } = await bidi.send('browsingContext.create', { type: 'tab' })
  await bidi.send('browsingContext.navigate', { context: tab, url: `http://page.example:${PORT}/`, wait: 'complete' })
  await sleep(2000)

  let imgs = []
  for (let i = 0; i < 25; i++) {
    imgs = await bidi.evaluate(tab, `[...document.images].map(i => ({ src: i.src, ok: i.complete && i.naturalWidth > 0 }))`)
    if (imgs.length === 11 && imgs.every(i => i.ok)) break
    await sleep(200)
  }
  const urls = log.proxy.map(p => p.url)
  check(
    'query-string image proxied with full raw URL',
    urls.includes(`http://img.example:${PORT}/photo.png?w=800&h=600&l=5`),
    JSON.stringify(urls)
  )
  check('escaped path proxied', urls.includes(`http://img.example:${PORT}/a%20b.png`))
  check('responsive (srcset) image proxied', urls.includes(`http://img.example:${PORT}/responsive.png?w=480`))
  check('settings forwarded', log.proxy.every(p => p.quality === 55 && p.grayscale === false && p.webp === true))
  check('svg not proxied', !urls.some(u => u.includes('.svg')) && log.img.includes('/logo.svg'))
  check('tracking pixel not proxied', !urls.some(u => u.includes('pixel')) && log.img.includes('/pixel.gif'))
  const hot = urls.filter(u => u.includes('hotlink')).length
  check('proxy 302 fallback: no redirect loop', hot === 1, `proxy saw hotlink ${hot}x`)
  check('proxy 302 fallback: original fetched', log.img.some(u => u.startsWith('/hotlink.png?sig=abc')), JSON.stringify(log.img))
  const proxied = () => log.proxy.filter(p => !p.url.includes('hotlink') && !p.failure).length
  check('private-network image not proxied', !urls.some(u => u.includes('127.0.0.1')) && log.img.includes('/local.png'))
  check('proxied images rendered despite page CSP', imgs.filter(i => i.ok).length === 11, JSON.stringify(imgs))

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
    stats = await bidi.evaluate(ext, 'chrome.storage.local.get("statistics").then(s => s.statistics)')
    if (stats && stats.filesFallback === 4) break
    await sleep(200)
  }
  check('fallback statistics counted', stats?.filesFallback === 4, JSON.stringify(stats))
  check('statistics recorded', stats?.filesProcessed === proxied() && stats?.bytesSaved === 700 * proxied(), JSON.stringify(stats))

  const badge = await bidi.evaluate(
    ext,
    `chrome.tabs.query({}).then(tabs => {
      const t = tabs.find(t => (t.url || '').startsWith('http://page.example'))
      return t ? chrome.action.getBadgeText({ tabId: t.id }) : null
    })`
  )
  check('fallback badge count', badge === '4', JSON.stringify(badge))

  const skipped = await bidi.evaluate(
    ext,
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
  await bidi.send('network.setCacheBehavior', { cacheBehavior: 'bypass' })
  await bidi.send('browsingContext.navigate', { context: tab, url: `http://page.example:${PORT}/?back`, wait: 'complete' })
  await sleep(2000)
  check('second load proxied again', proxied() === 3, JSON.stringify(log.proxy.map(p => p.url)))
  const badgeAfter = await bidi.evaluate(
    ext,
    `chrome.tabs.query({}).then(tabs => {
      const t = tabs.find(t => (t.url || '').startsWith('http://page.example'))
      return t ? chrome.action.getBadgeText({ tabId: t.id }) : null
    })`
  )
  check('badge reset on navigation', badgeAfter === '' || badgeAfter === '0', JSON.stringify(badgeAfter))

  // Test site rules: domain rule for 'example' should disable compression for all .example hosts
  log.proxy.length = 0
  log.img.length = 0
  await bidi.evaluate(ext, 'chrome.storage.local.set({ siteRules: [{ value: "example", scope: "domain", added: Date.now() }] })')
  await sleep(1000)
  await bidi.send('browsingContext.navigate', { context: tab, url: `http://page.example:${PORT}/?domain-rule`, wait: 'complete' })
  await sleep(2000)
  const domainRuleProxied = log.proxy.filter(p => !p.url.includes('hotlink')).length
  check('site rules: domain rule for example disables compression on subdomains', domainRuleProxied === 0, `${domainRuleProxied} images proxied, expected 0`)

  // Host rules match one exact hostname: a rule for a sibling host leaves
  // img.example compressed, a rule for img.example itself stops it.
  log.proxy.length = 0
  await bidi.evaluate(ext, 'chrome.storage.local.set({ siteRules: [{ value: "other.example", scope: "host", added: Date.now() }] })')
  await sleep(1000)
  await bidi.send('browsingContext.navigate', { context: tab, url: `http://page.example:${PORT}/?host-rule-sibling`, wait: 'complete' })
  await sleep(2000)
  const siblingProxied = log.proxy.filter(p => p.url.includes('img.example')).length
  check('site rules: host rule for a sibling host keeps img.example compressed', siblingProxied > 0, `${siblingProxied} img.example images proxied, expected >0`)

  log.proxy.length = 0
  await bidi.evaluate(ext, 'chrome.storage.local.set({ siteRules: [{ value: "img.example", scope: "host", added: Date.now() }] })')
  await sleep(1000)
  await bidi.send('browsingContext.navigate', { context: tab, url: `http://page.example:${PORT}/?host-rule`, wait: 'complete' })
  await sleep(2000)
  const hostProxied = log.proxy.filter(p => p.url.includes('img.example')).length
  check('site rules: host rule for img.example stops its images being proxied', hostProxied === 0, `${hostProxied} img.example images proxied, expected 0`)

  // Disabling must remove the redirect.
  log.proxy.length = 0
  await bidi.evaluate(ext, 'chrome.storage.local.set({ enabled: false, siteRules: [] })')
  await sleep(1000)
  await bidi.send('browsingContext.navigate', { context: tab, url: `http://page.example:${PORT}/?again`, wait: 'complete' })
  await sleep(2000)
  check('disabled: nothing proxied', log.proxy.length === 0, JSON.stringify(log.proxy))

  await bidi.send('browser.close').catch(() => {})
  bidi.close()
} catch (e) {
  failures++
  console.log('ERROR', e.message)
} finally {
  await sleep(1500)
  if (firefox && firefox.exitCode === null) {
    spawn('taskkill', ['/PID', String(firefox.pid), '/T', '/F'], { stdio: 'ignore' })
    await sleep(2000)
  }
  server.close()
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  console.log(failures ? `${failures} FAILED` : 'ALL PASSED')
  process.exit(failures ? 1 : 0)
}
