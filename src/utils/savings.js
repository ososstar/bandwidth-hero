import prettyBytes from 'pretty-bytes'

function asNumber(value) {
  const n = typeof value === 'number' ? value : Number(value)
  return isFinite(n) && n > 0 ? n : 0
}

/**
 * Numbers behind the savings card. `bytesProcessed` is the size of the
 * original images, `bytesSaved` how much of that was not downloaded.
 */
export function computeSavings(statistics = {}) {
  const original = asNumber(statistics.bytesProcessed)
  const saved = Math.min(asNumber(statistics.bytesSaved), original)
  const downloaded = original - saved
  const percent = original > 0 ? Math.round((saved / original) * 100) : 0
  // Share of the "Downloaded" bar that is real data; the rest is marked saved.
  const downloadedShare = original > 0 ? (downloaded / original) * 100 : 0
  return {
    original,
    saved,
    downloaded,
    percent,
    downloadedShare,
    images: asNumber(statistics.filesProcessed),
    fallback: asNumber(statistics.filesFallback),
    originalText: prettyBytes(original),
    savedText: prettyBytes(saved),
    downloadedText: prettyBytes(downloaded)
  }
}

export default computeSavings
