import React from 'react'
import renderer from 'react-test-renderer'
import Popup from './index'

describe('Popup site control', () => {
  let set
  beforeEach(() => {
    set = jest.fn()
    global.chrome = {
      storage: {
        local: { set },
        onChanged: { addListener: jest.fn(), removeListener: jest.fn() }
      }
    }
  })
  afterEach(() => {
    delete global.chrome
  })

  const radio = (c, label) =>
    c.root.findAllByProps({ role: 'radio' }).find(r => r.props.children === label)

  it('maps Compress / Skip host / Skip domain to siteRules add and remove', () => {
    const c = renderer.create(
      <Popup currentUrl="https://news.example.co.uk/a" tabId={1} siteRules={[]} />
    )
    renderer.act(() => radio(c, 'Skip host').props.onClick())
    let rules = set.mock.calls[set.mock.calls.length - 1][0].siteRules
    expect(rules.map(r => [r.value, r.scope])).toEqual([['news.example.co.uk', 'host']])
    expect(radio(c, 'Skip host').props['aria-checked']).toBe('true')

    renderer.act(() => radio(c, 'Skip domain').props.onClick())
    rules = set.mock.calls[set.mock.calls.length - 1][0].siteRules
    expect(rules.map(r => [r.value, r.scope])).toEqual([['example.co.uk', 'domain']])

    renderer.act(() => radio(c, 'Compress').props.onClick())
    rules = set.mock.calls[set.mock.calls.length - 1][0].siteRules
    expect(rules).toEqual([])
    expect(radio(c, 'Compress').props['aria-checked']).toBe('true')
  })

  it('navigates between the main and advanced screens', () => {
    const c = renderer.create(<Popup currentUrl="https://a.example/" tabId={1} />)
    expect(c.root.findAllByProps({ className: 'nav-link' }).length).toBe(1)
    renderer.act(() => c.root.findByProps({ className: 'nav-link' }).props.onClick())
    expect(c.root.findAllByProps({ 'aria-label': 'Back' }).length).toBeGreaterThan(0)
    renderer.act(() => c.root.findAllByProps({ 'aria-label': 'Back' })[0].props.onClick())
    expect(c.root.findAllByProps({ className: 'nav-link' }).length).toBe(1)
  })
})
