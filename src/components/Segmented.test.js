import React from 'react'
import renderer from 'react-test-renderer'
import Segmented from './Segmented'
import SiteCard from './SiteCard'

const OPTIONS = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
  { value: 'c', label: 'C' }
]

describe('Segmented', () => {
  it('exposes a radiogroup with one tab stop and aria-checked', () => {
    const c = renderer.create(
      <Segmented ariaLabel="Test" options={OPTIONS} value="b" onChange={() => {}} />
    )
    const radios = c.root.findAllByProps({ role: 'radio' })
    expect(radios.map(r => r.props['aria-checked'])).toEqual(['false', 'true', 'false'])
    expect(radios.map(r => r.props.tabIndex)).toEqual([-1, 0, -1])
    expect(c.root.findByProps({ role: 'radiogroup' }).props['aria-label']).toBe('Test')
  })

  it('moves the selection with arrow keys and wraps', () => {
    const onChange = jest.fn()
    const c = renderer.create(
      <Segmented ariaLabel="Test" options={OPTIONS} value="c" onChange={onChange} />
    )
    const radios = c.root.findAllByProps({ role: 'radio' })
    const key = (i, k) => radios[i].props.onKeyDown({ key: k, preventDefault() {} })
    key(2, 'ArrowRight')
    expect(onChange).toHaveBeenLastCalledWith('a')
    key(2, 'ArrowLeft')
    expect(onChange).toHaveBeenLastCalledWith('b')
    key(2, 'Home')
    expect(onChange).toHaveBeenLastCalledWith('a')
  })
})

describe('SiteCard', () => {
  const render = props =>
    renderer.create(
      <SiteCard
        hostname="news.example.co.uk"
        siteRules={[]}
        fallbackCount={0}
        onModeChange={() => {}}
        {...props}
      />
    )

  it('selects the option matching the current rules and shows the right hint', () => {
    const c = render({
      siteRules: [{ value: 'example.co.uk', scope: 'domain', added: 1 }]
    })
    const radios = c.root.findAllByProps({ role: 'radio' })
    expect(radios.map(r => r.props.children)).toEqual(['Compress', 'Skip host', 'Skip domain'])
    expect(radios.map(r => r.props['aria-checked'])).toEqual(['false', 'false', 'true'])
    const hint = c.root.findByProps({ className: 'site-hint muted' })
    expect(hint.props.children).toBe('Off for example.co.uk and its subdomains')
  })

  it('shows the amber fallback note under Compress', () => {
    const c = render({ fallbackCount: 4 })
    const hint = c.root.findByProps({ className: 'site-hint warn' })
    expect(hint.props.children).toBe('4 images here loaded from the original')
  })

  it('reports the chosen mode and disables the control without a host', () => {
    const onModeChange = jest.fn()
    const c = render({ onModeChange })
    c.root.findAllByProps({ role: 'radio' })[1].props.onClick()
    expect(onModeChange).toHaveBeenCalledWith('host')

    const empty = render({ hostname: '' })
    expect(empty.root.findAllByProps({ role: 'radio' }).every(r => r.props.disabled)).toBe(true)
  })
})
