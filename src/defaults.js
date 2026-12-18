export default {
  enabled: true,
  statistics: {
    filesProcessed: 0,
    bytesProcessed: 0,
    bytesSaved: 0,
    filesFallback: 0
  },
  disabledHosts: [],
  siteRules: [],
  convertBw: true,
  compressionLevel: 40,
  proxyUrl: '',
  isWebpSupported: false,
  // Manifest V3 can only remove a CSP header, not patch it. When enabled,
  // documents are served without CSP so proxied images aren't blocked.
  relaxCsp: true,
}
