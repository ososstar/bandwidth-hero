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

  // "Load original image" context-menu path: the background sends
  // bh-force-fallback to the content script, which asks for the fallback and
  // reloads the matching image (the native menu itself cannot be clicked from
  // CDP, so this drives the same message the click handler sends).
  const forceUrl = `http://img.example:${PORT}/photo.png?w=800&h=600&l=5`
  const forceUrlJs = JSON.stringify(forceUrl)
  const pageTabId = await bg.evaluate(`chrome.tabs.query({}).then(tabs => {
    const t = tabs.find(t => (t.url || '').startsWith('http://page.example'))
    return t ? t.id : null
  })`)
  const forcePrep = await tab.evaluate(`(() => {
    const url = ${forceUrlJs}
    const img = [...document.images].find(i => i.currentSrc === url || i.src === url)
    if (!img) return { found: false }
    window.__bhForce = { events: [] }
    const record = type => window.__bhForce.events.push({ type, src: img.currentSrc || img.src })
    img.addEventListener('load', () => record('load'))
    img.addEventListener('error', () => record('error'))
    return { found: true, src: img.src, currentSrc: img.currentSrc }
  })()`)
  check('force-fallback target image present', forcePrep && forcePrep.found, JSON.stringify(forcePrep))
  const forceResult = await bg.evaluate(`(async () => {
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
  })()`)
  check('force-fallback message handled', forceResult && forceResult.response?.handled === true, JSON.stringify(forceResult))

  let forced
  let forcedPage
  for (let i = 0; i < 40; i++) {
    forced = await bg.evaluate(`(async () => {
      const rules = await chrome.declarativeNetRequest.getSessionRules()
      const stored = await chrome.storage.local.get('statistics')
      const badge = await chrome.action.getBadgeText({ tabId: ${JSON.stringify(pageTabId)} })
      const rule = rules.find(r =>
        r.action && r.action.type === 'allow' && r.priority === 3 &&
        r.condition && r.condition.urlFilter === '|' + ${forceUrlJs} + '|'
      )
      return { rule: rule || null, statistics: stored.statistics, badge }
    })()`)
    forcedPage = await tab.evaluate(`(() => {
      const img = [...document.images].find(i => i.src === ${forceUrlJs})
      return {
        events: window.__bhForce ? window.__bhForce.events : [],
        src: img ? img.src : null,
        currentSrc: img ? img.currentSrc : null,
        ok: !!(img && img.complete && img.naturalWidth > 0)
      }
    })()`)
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

  // Popup layout with worst-case data: 50 site rules, large statistics, a
  // secret proxy path, and 14 skipped hosts. The popup is opened as a tab and
  // given an exact 560x520 viewport.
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
  const popupInfo = await bg.evaluate(`(async () => {
    await chrome.storage.local.set(${JSON.stringify(popupData)})
    const created = await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html'), active: true })
    await chrome.storage.session.set({
      skippedHosts: ${JSON.stringify(skippedHosts)},
      fallbackCounts: { [String(created.id)]: 98765 }
    })
    return { tabId: created.id, url: created.url }
  })()`)
  let popupTarget
  for (let i = 0; i < 40 && !popupTarget; i++) {
    await sleep(250)
    popupTarget = (await targets()).find(t => t.url && t.url.endsWith('/popup.html'))
  }
  check('popup opened in tab', !!popupTarget)
  if (!popupTarget) throw new Error('no popup target')
  const popup = await cdpSession(popupTarget.webSocketDebuggerUrl)
  await popup.send('Emulation.setDeviceMetricsOverride', {
    width: 560,
    height: 520,
    deviceScaleFactor: 1,
    mobile: false
  })
  for (let i = 0; i < 30; i++) {
    const ready = await popup.evaluate(`!!document.querySelector('.popup-tabs')`).catch(() => false)
    if (ready) break
    await sleep(200)
  }
  await sleep(500)

  const layout = await popup.evaluate(`(async () => {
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
  })()`)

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
  popup.close()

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
