// Shared by test/e2e.mjs and test/e2e-firefox.mjs: drives the popup page in a
// tab that is sized 360x600 and reports what it measured. The page tab that was
// active when the popup loaded is the "current site" (page.example).

export const POPUP_WIDTH = 360
export const MAIN_HEIGHT = 480
export const ADVANCED_HEIGHT = 600

export const POPUP_READY_SCRIPT = `!!document.querySelector('.screen-main')`

export const POPUP_LAYOUT_SCRIPT = `(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms))
  const measure = () => {
    const scroller = document.scrollingElement
    const overflow = []
    for (const el of document.querySelectorAll('*')) {
      const tag = (el.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || el instanceof SVGElement) continue
      if (el.classList.contains('sr-only')) continue
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue
      if (el.clientHeight === 0 && el.clientWidth === 0) continue
      // Deliberate single-line ellipsis truncation (host names) is not overflow.
      if (style.textOverflow === 'ellipsis' && el.scrollHeight <= el.clientHeight + 1) continue
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
        overflow.push({
          tag,
          cls: typeof el.className === 'string' ? el.className.slice(0, 60) : '',
          sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth,
          text: (el.textContent || '').trim().slice(0, 40)
        })
      }
    }
    // Buttons must keep their text on one line and inside their own box.
    const buttons = [...document.querySelectorAll('button:not(.chip)')].filter(b => b.offsetWidth).map(b => {
      const r = document.createRange()
      r.selectNodeContents(b)
      const t = r.getBoundingClientRect()
      const b2 = b.getBoundingClientRect()
      return {
        text: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 24),
        wraps: t.height > 0 && t.height > parseFloat(getComputedStyle(b).lineHeight || 20) * 1.6,
        touches: t.width > 0 && (t.left <= b2.left + 1 || t.right >= b2.right - 1)
      }
    })
    return {
      viewport: { w: innerWidth, h: innerHeight },
      body: { w: document.body.offsetWidth, h: document.body.offsetHeight },
      scroll: { h: scroller.scrollHeight, ch: scroller.clientHeight, w: scroller.scrollWidth, cw: scroller.clientWidth },
      overflow,
      badButtons: buttons.filter(b => b.wraps || b.touches)
    }
  }
  const q = s => document.querySelector(s)
  const radios = () => [...document.querySelectorAll('[role=radio]')]
  const checked = () => radios().filter(r => r.getAttribute('aria-checked') === 'true').map(r => r.textContent)
  const click = async el => { el.click(); await wait(250) }
  const rulesFor = async host => {
    const { siteRules } = await chrome.storage.local.get('siteRules')
    return siteRules.filter(r => r.value === host).map(r => r.scope)
  }
  const ruleLine = () => q('.site-rule').textContent
  const report = {}

  report.main = measure()
  report.headline = q('.story-title').textContent
  report.sentence = q('.story-line').textContent
  report.imagesLine = q('.savings-foot .num').textContent
  report.siteHost = q('.addr').getAttribute('title')
  report.hint = q('.site-hint').textContent
  report.hintWarn = q('.site-hint').classList.contains('warn')
  report.powerStatus = q('#power-status').textContent
  report.initialChecked = checked()

  // Three-option site control.
  const byLabel = label => radios().find(r => r.textContent === label)
  await click(byLabel('Skip host'))
  report.afterHost = { checked: checked(), rules: await rulesFor('page.example'), hint: q('.site-hint').textContent, rule: ruleLine(), address: q('.addr').textContent }
  await click(byLabel('Skip domain'))
  report.afterDomain = { checked: checked(), rules: await rulesFor('page.example'), hint: q('.site-hint').textContent, rule: ruleLine(), address: q('.addr').textContent }
  report.mainSkipped = measure()
  // Arrow keys move the selection like native radios.
  byLabel('Skip domain').focus()
  byLabel('Skip domain').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
  await wait(250)
  report.afterArrow = { checked: checked(), rules: await rulesFor('page.example') }
  await click(byLabel('Compress'))
  report.afterCompress = { checked: checked(), rules: await rulesFor('page.example'), hint: q('.site-hint').textContent, rule: ruleLine(), address: q('.addr').textContent }

  // Advanced screen.
  await click(q('.nav-link'))
  report.advanced = measure()
  report.title = q('.screen-title').textContent
  report.rulesTitle = q('#rules-h').textContent
  report.ruleRows = [...document.querySelectorAll('.rule-row')].length
  report.pager = (q('.pager') || {}).textContent || ''
  report.chips = [...document.querySelectorAll('.chip')].length
  report.maskedUrl = q('#svc-url').value
  await click(document.querySelector('[aria-label="Show secret"]'))
  report.revealedUrl = q('#svc-url').value
  report.advancedRevealed = measure()
  await click(document.querySelector('[aria-label="Hide secret"]'))
  report.maskedAgain = q('#svc-url').value

  await click([...document.querySelectorAll('.btn-text')].find(b => b.textContent.startsWith('Add site')))
  report.advancedAdding = measure()
  const input = q('#add-site')
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(input, 'intranet.lan')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await wait(100)
  await click(q('.add-row button[type=submit]'))
  report.addedRule = await rulesFor('intranet.lan')
  await click(radios().find(r => r.textContent === 'Extreme'))
  report.level = (await chrome.storage.local.get('compressionLevel')).compressionLevel
  report.levelChecked = checked()
  report.advancedAfter = measure()
  report.status = q('.status-text').textContent

  await click(document.querySelector('[aria-label="Back"]'))
  report.backOnMain = !!q('.screen-main')
  return report
})()`

export function checkPopupReport(check, r) {
  const fits = (name, m, h) => {
    const sizeOk = m.body.w === POPUP_WIDTH && m.body.h === h
    check(
      `popup ${name} is ${POPUP_WIDTH}x${h} with no page overflow`,
      sizeOk && m.scroll.h <= m.scroll.ch && m.scroll.w <= m.scroll.cw,
      `body ${m.body.w}x${m.body.h}, scroll ${m.scroll.w}x${m.scroll.h} in ${m.scroll.cw}x${m.scroll.ch}`
    )
    check(`popup ${name} has no overflowing element`, m.overflow.length === 0, JSON.stringify(m.overflow))
    check(`popup ${name} buttons keep text on one line inside their borders`, m.badButtons.length === 0, JSON.stringify(m.badButtons))
  }
  fits('main', r.main, MAIN_HEIGHT)
  fits('main (rule applied)', r.mainSkipped, MAIN_HEIGHT)
  fits('advanced', r.advanced, ADVANCED_HEIGHT)
  fits('advanced (secret revealed)', r.advancedRevealed, ADVANCED_HEIGHT)
  fits('advanced (add site open)', r.advancedAdding, ADVANCED_HEIGHT)
  fits('advanced (after edits)', r.advancedAfter, ADVANCED_HEIGHT)

  check(
    'popup savings story shows large statistics',
    r.headline === 'You saved 23.5 GB on images' &&
      r.sentence === 'Pages sent 123 GB. You downloaded only 100 GB, 19% less.' &&
      r.imagesLine.replace(/[^0-9]/g, '') === '987654321' &&
      r.powerStatus === 'On',
    JSON.stringify({ h: r.headline, s: r.sentence, i: r.imagesLine })
  )
  check(
    'popup main shows the current host and the amber per-tab fallback note',
    r.siteHost === 'page.example' &&
      r.hintWarn &&
      r.hint.replace(/[^0-9]/g, '') === '98765' &&
      r.hint.endsWith('images here loaded from the original') &&
      r.initialChecked.join() === 'Compress',
    JSON.stringify({ host: r.siteHost, hint: r.hint, checked: r.initialChecked })
  )
  check(
    'site control: Skip host adds a host rule',
    r.afterHost.checked.join() === 'Skip host' &&
      r.afterHost.rules.join() === 'host' &&
      r.afterHost.hint === 'Only page.example is skipped, not its subdomains' &&
      r.afterHost.rule === 'Rule ·Hostpage.example' &&
      r.afterHost.address === 'page.example',
    JSON.stringify(r.afterHost)
  )
  check(
    'site control: Skip domain swaps it for a domain rule',
    r.afterDomain.checked.join() === 'Skip domain' &&
      r.afterDomain.rules.join() === 'domain' &&
      r.afterDomain.hint === 'page.example and its subdomains are skipped' &&
      r.afterDomain.rule === 'Rule ·Domainpage.example' &&
      r.afterDomain.address === '*.page.example',
    JSON.stringify(r.afterDomain)
  )
  check(
    'site control: arrow keys move the selection',
    r.afterArrow.checked.join() === 'Skip host' && r.afterArrow.rules.join() === 'host',
    JSON.stringify(r.afterArrow)
  )
  check(
    'site control: Compress removes the rules again',
    r.afterCompress.checked.join() === 'Compress' && r.afterCompress.rules.length === 0,
    JSON.stringify(r.afterCompress)
  )
  check(
    'popup advanced lists rules with a pager and skipped-host chips',
    r.title === 'Advanced settings' &&
      r.rulesTitle.startsWith('Compression off on 50 sites') &&
      r.ruleRows === 3 &&
      r.pager.includes('of 50') &&
      r.chips >= 1,
    JSON.stringify({ t: r.rulesTitle, rows: r.ruleRows, pager: r.pager, chips: r.chips })
  )
  check(
    'popup proxy URL is masked until revealed',
    !r.maskedUrl.includes('secret-service-path') &&
      r.revealedUrl.endsWith('/secret-service-path') &&
      r.maskedAgain === r.maskedUrl,
    JSON.stringify({ masked: r.maskedUrl, revealed: r.revealedUrl })
  )
  check(
    'popup advanced edits persist (manual rule, compression level)',
    r.addedRule.join() === 'host' && r.level === 20 && r.levelChecked.join() === 'Extreme',
    JSON.stringify({ added: r.addedRule, level: r.level, checked: r.levelChecked })
  )
  check('popup back link returns to the main screen', r.backOnMain === true)
}
