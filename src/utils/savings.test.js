import { computeSavings } from './savings'

describe('computeSavings', () => {
  it('derives downloaded size and percent from original and saved bytes', () => {
    const s = computeSavings({
      filesProcessed: 1284,
      bytesProcessed: 312000000,
      bytesSaved: 214000000,
      filesFallback: 4
    })
    expect(s.downloaded).toBe(98000000)
    expect(s.percent).toBe(69)
    expect(s.images).toBe(1284)
    expect(s.fallback).toBe(4)
    expect(s.savedText).toBe('214 MB')
    expect(s.originalText).toBe('312 MB')
    expect(s.downloadedText).toBe('98 MB')
    expect(Math.round(s.downloadedShare)).toBe(31)
  })

  it('handles empty, junk and inconsistent statistics', () => {
    expect(computeSavings({}).percent).toBe(0)
    expect(computeSavings({ bytesProcessed: 'x', bytesSaved: NaN }).original).toBe(0)
    const s = computeSavings({ bytesProcessed: 100, bytesSaved: 250 })
    expect(s.saved).toBe(100)
    expect(s.downloaded).toBe(0)
    expect(s.percent).toBe(100)
  })
})
