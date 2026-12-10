# Proxy patch for the Manifest V3 extension

Extension 3.x needs a compression proxy that includes these two files. Stock
[bandwidth-hero-proxy](https://github.com/ayastreb/bandwidth-hero-proxy) will
**not** work correctly with it.

| File | Replaces | Why |
| --- | --- | --- |
| `params.js` | `src/params.js` | MV3 redirects with `declarativeNetRequest`, which can't percent-encode. The image URL arrives raw as the **last** parameter (`?jpeg=0&bw=1&l=40&url=https://cdn/a.png?w=800&h=600`). Stock `req.query.url` would cut it at the first `&`. Encoded URLs from the 2.x extension still work. |
| `redirect.js` | `src/redirect.js` | When the proxy can't fetch or compress an image, it redirects to the original. MV3 can't remember which images it already proxied, so the original is tagged `bh-bypass=1` and the extension leaves it alone. Without this, the browser loops proxy → original → proxy until `ERR_TOO_MANY_REDIRECTS`. It also stops raw URLs from being double-encoded (`%20` → `%2520`). |

## Install

Copy both files over `src/params.js` and `src/redirect.js` in your proxy
checkout and redeploy. Nothing else changes: the health check (`GET /` returns
`bandwidth-hero-proxy`), the `x-original-size` and `x-bytes-saved` headers, and
the compression options all stay the same.

The patch expects an Express-style request (`req.originalUrl` or `req.url`
holding the raw path and query). A port to a serverless runtime needs the same
rule: everything after the first `url=` is the image URL, and the fallback
redirect gets `bh-bypass=1` appended.

Behaviour change: `jpeg=0` now means WebP output, as the extension intends.
Stock `!req.query.jpeg` treated the string `"0"` as true and always sent JPEG.

Tests: `npx jest proxy-patch` from the extension repo.
