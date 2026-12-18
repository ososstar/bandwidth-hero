/**
 * When an image fails to load after being redirected to the compression proxy
 * (proxy refuses private/intranet URLs with 400, returns an HTML login page,
 * or is down) ask the background to allow the original URL and retry once.
 */
;(() => {
  const protocol = (location && location.protocol) || ''
  // Content scripts should not run on extension pages, but be defensive.
  if (/^(chrome|moz|safari-web|edge)-extension:$/.test(protocol)) return

  // Each element + URL pair is retried at most once, so a still-broken image
  // cannot trigger an endless reload loop.
  const retried = new WeakMap()

  function requestFallback(img, url, force = false) {
    if (!url) return

    let urls = retried.get(img)
    if (!urls) {
      urls = new Set()
      retried.set(img, urls)
    }
    if (!force && urls.has(url)) return
    urls.add(url)

    try {
      chrome.runtime.sendMessage({ type: 'bh-fallback', url }, response => {
        // Accessing lastError suppresses "Receiving end does not exist".
        if (chrome.runtime.lastError) return
        if (!response || response.retry !== true) return
        reloadImage(img, force)
      })
    } catch (e) {}
  }

  function retryImage(img) {
    const url = img.currentSrc || img.src
    if (!url) return
    requestFallback(img, url)
  }

  function forceOriginalImage(url) {
    if (!url) return
    const images = document.images ? Array.from(document.images) : []
    let match = null
    for (let i = images.length - 1; i >= 0; i--) {
      const img = images[i]
      if (img.currentSrc === url || img.src === url) {
        match = img
        break
      }
    }
    if (!match) return
    requestFallback(match, url, true)
  }

  function reloadImage(img, force = false) {
    const picture = img.closest ? img.closest('picture') : null
    const sources = picture ? Array.from(picture.querySelectorAll('source')) : []
    const sourceSrcsets = sources.map(source => source.getAttribute('srcset'))
    const srcset = img.getAttribute('srcset')
    const src = img.getAttribute('src')

    const restore = () => {
      sources.forEach((source, index) => {
        if (sourceSrcsets[index] !== null) source.srcset = sourceSrcsets[index]
      })
      if (srcset !== null) img.srcset = srcset
      if (src !== null) img.src = src
    }

    if (!force) {
      restore()
      return
    }

    // Re-assigning the same URL to an already loaded image is a no-op in
    // browsers, so briefly switch to a data URI before restoring the source.
    sources.forEach((source, index) => {
      if (sourceSrcsets[index] !== null) source.removeAttribute('srcset')
    })
    if (srcset !== null) img.removeAttribute('srcset')
    if (src !== null) img.removeAttribute('src')
    if (srcset === null && src === null) return

    try {
      img.src =
        'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
    } catch (e) {}
    setTimeout(restore, 0)
  }

  document.addEventListener(
    'error',
    event => {
      const target = event.target
      if (!target || target.tagName !== 'IMG') return
      retryImage(target)
    },
    true
  )

  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message || message.type !== 'bh-force-fallback') return
      forceOriginalImage(message.url)
      if (typeof sendResponse === 'function') sendResponse({ handled: true })
    })
  }
})()
