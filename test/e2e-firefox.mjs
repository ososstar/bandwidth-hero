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

  // "Load original image" context-menu path: the background sends
  // bh-force-fallback to the content script, which asks for the fallback and
  // reloads the matching image. The context menu itself is native, so this
  // drives the same message the click handler sends.
  log.img.length = 0
  const forceUrl = `http://img.example:${PORT}/photo.png?w=800&h=600&l=5`
  const forceUrlJs = JSON.stringify(forceUrl)
  const pageTabId = await bidi.evaluate(
    ext,
    `chrome.tabs.query({}).then(tabs => {
      const t = tabs.find(t => (t.url || '').startsWith('http://page.example'))
      return t ? t.id : null
    })`
  )
  const forcePrep = await bidi.evaluate(
    tab,
    `(() => {
      const url = ${forceUrlJs}
      const img = [...document.images].find(i => i.currentSrc === url || i.src === url)
      if (!img) return { found: false }
      window.__bhForce = { events: [] }
      const record = type => window.__bhForce.events.push({ type, src: img.currentSrc || img.src })
      img.addEventListener('load', () => record('load'))
      img.addEventListener('error', () => record('error'))
      return { found: true, src: img.src, currentSrc: img.currentSrc }
    })()`
  )
  check('force-fallback target image present', forcePrep && forcePrep.found, JSON.stringify(forcePrep))
  const forceResult = await bidi.evaluate(
    ext,
    `(async () => {
      if (${JSON.stringify(pageTabId)} === null) return { error: 'no page tab' }
      try {
        const response = await chrome.tabs.sendMessage(
          ${JSON.stringify(pageTabId)},
          { type: 'bh-force-fallback', url: ${forceUrlJs} },
          { frameId: 0 }
        )
        return { tabId: ${JSON.stringify(pageTabId)}, response }
      } catch (e) {
        return { error: String(e) }
      }
    })()`
  )
  check('force-fallback message handled', forceResult && forceResult.response?.handled === true, JSON.stringify(forceResult))

  let forced
  let forcedPage
  for (let i = 0; i < 40; i++) {
    forced = await bidi.evaluate(
      ext,
      `(async () => {
        const rules = await chrome.declarativeNetRequest.getSessionRules()
        const stored = await chrome.storage.local.get('statistics')
        const badge = await chrome.action.getBadgeText({ tabId: ${JSON.stringify(pageTabId)} })
        const rule = rules.find(r =>
          r.action && r.action.type === 'allow' && r.priority === 3 &&
          r.condition && r.condition.urlFilter === '|' + ${forceUrlJs} + '|'
        )
        return { rule: rule || null, statistics: stored.statistics, badge }
      })()`
    )
    forcedPage = await bidi.evaluate(
      tab,
      `(() => {
        const img = [...document.images].find(i => i.src === ${forceUrlJs})
        return {
          events: window.__bhForce ? window.__bhForce.events : [],
          src: img ? img.src : null,
          currentSrc: img ? img.currentSrc : null,
          ok: !!(img && img.complete && img.naturalWidth > 0)
        }
      })()`
    )
    const reloaded =
      forcedPage.events.some(ev => ev.type === 'load' && ev.src === forceUrl) &&
      forcedPage.currentSrc === forceUrl &&
      forcedPage.ok
    if (
      forced.rule &&
      forced.statistics &&
      forced.statistics.filesFallback === 5 &&
      forced.badge === '1' &&
      reloaded
    ) {
      break
    }
    await sleep(200)
  }
  check(
    'force fallback adds session allow rule and counts fallback',
    !!forced.rule &&
      forced.rule.action.type === 'allow' &&
      forced.rule.priority === 3 &&
      forced.rule.condition.urlFilter === `|${forceUrl}|` &&
      forced.statistics.filesFallback === 5 &&
      forced.badge === '1',
    JSON.stringify(forced)
  )
  check(
    'force fallback reloads the original image',
    !!forcedPage &&
      forcedPage.events.some(ev => ev.type === 'load' && ev.src === forceUrl) &&
      forcedPage.currentSrc === forceUrl &&
      forcedPage.ok,
    JSON.stringify(forcedPage)
  )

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

  // Popup layout with worst-case data: 50 site rules, large statistics and a
  // secret proxy path. The popup is opened as a tab and sized to 560x520.
  const popupData = {
    enabled: true,
    proxyUrl: `http://proxy.example:${PORT}/secret-service-path`,
    convertBw: true,
    compressionLevel: 40,
    relaxCsp: true,
    popupTab: 'overview',
    statistics: {
      filesProcessed: 987654321,
      bytesProcessed: 123456789012,
      bytesSaved: 23456789012,
      filesFallback: 4321
    },
    siteRules: Array.from({ length: 50 }, (_, i) => ({
      value: `site-${i + 1}.example`,
      scope: i % 2 === 0 ? 'domain' : 'host',
      added: 1000 + i
    }))
  }
  const skippedHosts = Array.from({ length: 14 }, (_, i) => ({
    host: `skipped-${i + 1}.example`,
    reason: i % 2 === 0 ? 'status-400' : 'repeated-failures',
    at: 1000 + i
  }))
  await bidi.evaluate(
    ext,
    `chrome.storage.local.set(${JSON.stringify(popupData)})`
  )
  const popupInfo = await bidi.evaluate(
    ext,
    `(async () => {
      const created = await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html'), active: true })
      await chrome.storage.session.set({
        skippedHosts: ${JSON.stringify(skippedHosts)},
        fallbackCounts: { [String(created.id)]: 98765 }
      })
      return { tabId: created.id, windowId: created.windowId, url: created.url }
    })()`
  )
  let popupContext
  for (let i = 0; i < 30 && !popupContext; i++) {
    await sleep(250)
    const { contexts } = await bidi.send('browsingContext.getTree', {})
    popupContext = contexts.find(
      c => c.url && c.url.startsWith(`${EXT_ORIGIN}/popup.html`)
    )?.context
  }
  check('popup opened in tab', !!popupContext)
  if (!popupContext) throw new Error('no popup context')

  // BiDi setViewport rejects privileged moz-extension pages, so resize the
  // window to give the popup tab a 560x520 viewport.
  const popupInnerSize = () => bidi.evaluate(popupContext, `({ w: innerWidth, h: innerHeight })`)
  const popupOuterSize = () =>
    bidi.evaluate(
      ext,
      `chrome.windows.get(${popupInfo.windowId}).then(w => ({ width: w.width, height: w.height }))`
    )
  let popupInner = await popupInnerSize()
  let popupOuter = await popupOuterSize()
  for (let i = 0; i < 4 && (popupInner.w !== 560 || popupInner.h !== 520); i++) {
    const width = Math.max(200, popupOuter.width + (560 - popupInner.w))
    const height = Math.max(200, popupOuter.height + (520 - popupInner.h))
    await bidi.evaluate(
      ext,
      `chrome.windows.update(${popupInfo.windowId}, { width: ${width}, height: ${height} })`
    )
    await sleep(400)
    popupInner = await popupInnerSize()
    popupOuter = await popupOuterSize()
  }
  check(
    'popup tab sized to 560x520 viewport',
    popupInner.w === 560 && popupInner.h === 520,
    JSON.stringify({ inner: popupInner, outer: popupOuter })
  )
  for (let i = 0; i < 30; i++) {
    const ready = await bidi
      .evaluate(popupContext, `!!document.querySelector('.popup-tabs')`)
      .catch(() => false)
    if (ready) break
    await sleep(200)
  }
  await sleep(500)

  const layout = await bidi.evaluate(
    popupContext,
    `(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms))
      const measure = () => {
        const scroller = document.scrollingElement
        const overflow = []
        const elements = document.querySelectorAll('*')
        for (const el of elements) {
          const tag = (el.tagName || '').toLowerCase()
          if (tag === 'input' || tag === 'textarea' || tag === 'select') continue
          const style = getComputedStyle(el)
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue
          const rect = el.getBoundingClientRect()
          if (rect.width === 0 && rect.height === 0) continue
          if (el.clientHeight === 0 && el.clientWidth === 0) continue
          if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
            overflow.push({
              tag,
              cls: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
              sh: el.scrollHeight,
              ch: el.clientHeight,
              sw: el.scrollWidth,
              cw: el.clientWidth,
              text: (el.textContent || '').trim().slice(0, 40)
            })
          }
        }
        return {
          viewport: { w: innerWidth, h: innerHeight },
          body: { w: document.body.offsetWidth, h: document.body.offsetHeight },
          scroll: {
            h: scroller.scrollHeight,
            ch: scroller.clientHeight,
            w: scroller.scrollWidth,
            cw: scroller.clientWidth
          },
          overflow
        }
      }
      const report = {}
      for (const tab of ['overview', 'sites', 'compression', 'service']) {
        document.getElementById('popup-tab-' + tab).click()
        await wait(150)
        report[tab] = measure()
      }
      document.getElementById('popup-tab-overview').click()
      await wait(150)
      report.tiles = [...document.querySelectorAll('.stat-value')].map(el => el.textContent)
      report.header = (document.querySelector('.popup-header') || {}).textContent || ''
      document.querySelector('.stat-tile-clickable').click()
      await wait(150)
      report['sites-skipped'] = measure()
      report.fallbackTile = {
        activeTab: document.querySelector('.popup-tabs .item.active')
          ? document.querySelector('.popup-tabs .item.active').getAttribute('data-tab')
          : '',
        skippedShown: !!document.querySelector('.site-rules-table-skipped')
      }
      return report
    })()`
  )

  for (const tab of ['overview', 'sites', 'compression', 'service', 'sites-skipped']) {
    const m = layout[tab]
    const fits = m.scroll.h <= m.scroll.ch && m.scroll.w <= m.scroll.cw
    check(
      `popup ${tab} fits 560x520 without page overflow`,
      m.body.w === 560 && m.body.h === 520 && fits,
      `body ${m.body.w}x${m.body.h}, scroll ${m.scroll.w}x${m.scroll.h} in ${m.scroll.cw}x${m.scroll.ch}`
    )
    check(
      `popup ${tab} has no overflowing visible element`,
      m.overflow.length === 0,
      JSON.stringify(m.overflow)
    )
  }
  check(
    'popup fallback tile switches to sites with skipped hosts expanded',
    layout.fallbackTile.activeTab === 'sites' && layout.fallbackTile.skippedShown,
    JSON.stringify(layout.fallbackTile)
  )
  check(
    'popup shows large statistics and per-tab fallback count',
    layout.tiles[0].replace(/[^0-9]/g, '') === '987654321' &&
      layout.tiles[3].replace(/[^0-9]/g, '') === '4321' &&
      layout.header.includes('98765 fallbacks'),
    JSON.stringify({ tiles: layout.tiles, header: layout.header })
  )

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
