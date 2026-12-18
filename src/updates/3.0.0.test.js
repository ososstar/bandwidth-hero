describe('3.0.0 update migration', () => {
  let migration
  let set

  beforeEach(() => {
    jest.resetModules()
    set = jest.fn()
    global.chrome = { storage: { local: { set } } }
    const loaded = require('./3.0.0')
    migration = typeof loaded === 'function' ? loaded : loaded.default
  })

  afterEach(() => {
    delete global.chrome
  })

  it('adds filesFallback to existing statistics', () => {
    const state = {
      statistics: { filesProcessed: 12, bytesProcessed: 1000, bytesSaved: 400 }
    }
    migration(state)
    expect(state.statistics.filesFallback).toBe(0)
    expect(set).toHaveBeenCalledWith(state)
  })

  it('keeps an existing filesFallback value and does not write', () => {
    const state = {
      statistics: { filesProcessed: 12, bytesProcessed: 1000, bytesSaved: 400, filesFallback: 3 }
    }
    migration(state)
    expect(state.statistics.filesFallback).toBe(3)
    expect(set).not.toHaveBeenCalled()
  })
})
