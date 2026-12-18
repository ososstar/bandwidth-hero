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

describe('3.0.0 update migration: site rules', () => {
  let set
  beforeEach(() => {
    jest.resetModules()
    set = jest.fn()
    global.chrome = { storage: { local: { set } } }
  })
  afterEach(() => {
    delete global.chrome
  })

  it('turns disabledHosts into host rules and keeps disabledHosts', () => {
    const migration = require('./3.0.0')
    const state = {
      statistics: { filesFallback: 0 },
      disabledHosts: ['Example.com', 'example.com', '', 'bad host', 'news.bbc.co.uk']
    }
    migration(state)
    expect(state.siteRules.map(r => [r.value, r.scope])).toEqual([
      ['example.com', 'host'],
      ['news.bbc.co.uk', 'host']
    ])
    expect(state.disabledHosts).toHaveLength(5)
    expect(set).toHaveBeenCalledWith(state)
  })

  it('does not overwrite existing site rules', () => {
    const migration = require('./3.0.0')
    const existing = [{ value: 'a.com', scope: 'domain', added: 1 }]
    const state = { statistics: { filesFallback: 0 }, disabledHosts: ['b.com'], siteRules: existing }
    migration(state)
    expect(state.siteRules).toBe(existing)
    expect(set).not.toHaveBeenCalled()
  })
})
