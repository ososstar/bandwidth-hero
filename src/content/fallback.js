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

  function retryImage(img) {
    const url = img.currentSrc || img.src
    if (!url) return

    let urls = retried.get(img)
    if (!urls) {
      urls = new Set()
      retried.set(img, urls)
    }
    if (urls.has(url)) return
    urls.add(url)

    try {
      chrome.runtime.sendMessage({ type: 'bh-fallback', url }, response => {
        // Accessing lastError suppresses "Receiving end does not exist".
        if (chrome.runtime.lastError) return
        if (!response || response.retry !== true) return
        reloadImage(img)
      })
    } catch (e) {}
  }

  function reloadImage(img) {
    const picture = img.closest ? img.closest('picture') : null
    if (picture) {
      const sources = picture.querySelectorAll('source')
      for (let i = 0; i < sources.length; i++) {
        const source = sources[i]
        const srcset = source.getAttribute('srcset')
        if (srcset !== null) source.srcset = srcset
      }
    }

    const srcset = img.getAttribute('srcset')
    if (srcset !== null) img.srcset = srcset

    const src = img.getAttribute('src')
    if (src !== null) img.src = src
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
})()
