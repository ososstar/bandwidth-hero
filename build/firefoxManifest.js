/**
 * Turns the Chromium manifest (src/manifest.json) into the Firefox one.
 *
 * Firefox runs MV3 background code as an event page, not a service worker,
 * and needs a fixed add-on ID so its storage survives updates and AMO can
 * sign it. background.js already copes with being unloaded when idle, so it
 * runs unchanged.
 */
const GECKO_ID = 'bandwidth-hero-mv3@ososstar.github.io'
const MIN_FIREFOX = '140.0'

module.exports = function firefoxManifest(chromeManifest) {
  const manifest = JSON.parse(JSON.stringify(chromeManifest))

  delete manifest.minimum_chrome_version
  manifest.background = { scripts: [chromeManifest.background.service_worker] }
  manifest.browser_specific_settings = {
    gecko: {
      id: GECKO_ID,
      strict_min_version: MIN_FIREFOX,
      // Nothing is sent anywhere except to the compression service the user
      // configures themselves.
      data_collection_permissions: { required: ['none'] }
    }
  }

  return manifest
}

module.exports.GECKO_ID = GECKO_ID
