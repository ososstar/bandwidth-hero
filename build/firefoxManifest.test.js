const firefoxManifest = require('./firefoxManifest')
const chromeManifest = require('../src/manifest.json')

describe('firefoxManifest', () => {
  const manifest = firefoxManifest(chromeManifest)

  it('uses background scripts instead of a service worker', () => {
    expect(manifest.background).toEqual({ scripts: ['background.bundle.js'] })
  })

  it('sets a fixed gecko id and declares no data collection', () => {
    expect(manifest.browser_specific_settings.gecko.id).toBe(firefoxManifest.GECKO_ID)
    expect(manifest.browser_specific_settings.gecko.data_collection_permissions).toEqual({
      required: ['none']
    })
  })

  it('drops Chromium-only keys and keeps the rest', () => {
    expect(manifest.minimum_chrome_version).toBeUndefined()
    expect(manifest.permissions).toEqual(chromeManifest.permissions)
    expect(manifest.host_permissions).toEqual(['<all_urls>'])
    expect(manifest.version).toBe(chromeManifest.version)
  })

  it('does not modify the Chromium manifest', () => {
    expect(chromeManifest.background).toEqual({ service_worker: 'background.bundle.js' })
  })

  it('keeps the fallback content script', () => {
    expect(manifest.content_scripts).toEqual(chromeManifest.content_scripts)
    expect(manifest.content_scripts[0].js).toContain('fallback.bundle.js')
  })
})
