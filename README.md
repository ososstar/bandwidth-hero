![Bandwidth Hero](https://raw.githubusercontent.com/ayastreb/bandwidth-hero/master/src/assets/logo.png)

[![Build Status](https://travis-ci.org/ayastreb/bandwidth-hero.svg?branch=master)](https://travis-ci.org/ayastreb/bandwidth-hero)
[![Code Climate](https://codeclimate.com/github/ayastreb/bandwidth-hero/badges/gpa.svg)](https://codeclimate.com/github/ayastreb/bandwidth-hero)

Bandwidth Hero is an open-source browser extension which reduces the amount of data consumed when
you browse web pages by compressing all images on the page. It uses
[data compression service](https://github.com/ayastreb/bandwidth-hero-proxy) to convert images to
low-resolution [WebP](https://developers.google.com/speed/webp/) or JPEG images.

## Manifest V3 (3.x)

Version 3 is a Manifest V3 port for current Chrome and Edge, which no longer allow blocking
`webRequest`. Images are redirected with `declarativeNetRequest` rules instead, and that changes
what the compression service has to accept:

- **Your proxy needs the patch in [`proxy-patch/`](proxy-patch/README.md).** The image URL is sent
  unencoded as the last parameter. Failed images are redirected back with a `bh-bypass=1` marker.
- **Strict-CSP sites:** while compression is active, the extension removes the page's
  `Content-Security-Policy` header so proxied images can load. MV3 can only remove the header, not
  edit it. Turn this off under Compression settings, or add the site to the disabled list.
- Images on localhost and private IPs, SVGs, favicons and known tracking pixels are never proxied.

Build with `npm install && npm run build`, then load `dist/` with "Load unpacked". Run `npm test`
for unit tests and `npm run test:e2e` for a headless Edge end-to-end test (Windows).

### Firefox

The same code builds for Firefox 140+, which runs the background script as an event page instead
of a service worker. `build/firefoxManifest.js` derives the Firefox manifest from
`src/manifest.json` (add-on ID `bandwidth-hero-mv3@ososstar.github.io`).

```
npm run build:firefox      # -> dist-firefox/
npm run test:e2e:firefox   # headless Firefox over WebDriver BiDi (Windows)
npm run package:firefox    # unsigned zip in web-ext-artifacts/
npm run sign:firefox       # signed .xpi in web-ext-artifacts/ (needs AMO API keys, see below)
```

Release Firefox only keeps signed add-ons. `sign:firefox` uses AMO's unlisted channel: Mozilla
signs the add-on automatically but doesn't list it in the store. Create an API key at
https://addons.mozilla.org/developers/addon/api/key/ and pass it as the `WEB_EXT_API_KEY` and
`WEB_EXT_API_SECRET` environment variables. Each signed upload needs a new `version` in
`src/manifest.json`. To try it without signing, load `dist-firefox/manifest.json` from
`about:debugging#/runtime/this-firefox` > "Load Temporary Add-on". The add-on is removed when
Firefox restarts.

Firefox lets users turn off an MV3 add-on's site access. Without it the request rules do nothing,
so the setup page then shows an "Allow access to all websites" button.

## How It Works?

![Workflow](https://raw.githubusercontent.com/ayastreb/bandwidth-hero/master/how-it-works.png)

1. When active, Bandwidth Hero intercepts all images loading requests
2. It sends each image URL to the data compression service
3. Compression service downloads the original image
4. Once image is downloaded it is then converted to low-resolution
   [WebP](https://developers.google.com/speed/webp/)/JPEG image.
5. Compression service returns processed image to the browser

## Privacy Consideration

After installing the extension you need to setup data compression service.

Please refer to [data compression service docs](https://github.com/ayastreb/bandwidth-hero-proxy)
for detailed instructions on how to run your own service.

Once you have your own instance running, click "Configure data compression service" button under
"Compression settings" in the extension popup.

## Installation

[![Get Extension](https://developer.chrome.com/webstore/images/ChromeWebStore_Badge_v2_340x96.png)](https://chrome.google.com/webstore/detail/bandwidth-hero/mmhippoadkhcflebgghophicgldbahdb?hl=en-US)

[![Get Firefox Addon](https://raw.githubusercontent.com/ayastreb/bandwidth-hero/master/ff-addon-badge.png)](https://addons.mozilla.org/en-US/firefox/addon/bandwidth-hero/)

## Build From Source

If you want to build this extension from source, you will need to install [Node.js](https://nodejs.org/en/download/package-manager/)

Here's how to install it on Ubuntu 16:

```
curl -sL https://deb.nodesource.com/setup_8.x | sudo -E bash -
sudo apt-get install -y nodejs
```

and make sure it works:

```
node -v
->v8.9.4
npm -v
->5.6.0
```

When you have `node` and `npm` available, get the latest source code from GitHub:

```
git clone https://github.com/ayastreb/bandwidth-hero.git
cd bandwidth-hero/
```

and install dependencies:

```
npm install
->...
->added 1108 packages in 30.127s
```

run test suite to check that everything is ok:

```
npm test
->all tests should pass
```

and build the extension:

```
npm run build
->...
->Hash: 5cc956a28d496fc03ff3
->Version: webpack 4.29.6
->Time: 3262ms
->...
```

Webpack will produce compiled extension code and assets into `dist` directory.

You can zip this directory and load it into the browser as local extension.

```
cd dist/
tar -zcvf bandwidth-hero.zip .
```

## Credits

daredevil logo by Daniel Pineda from the Noun Project
