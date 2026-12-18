import React from 'react'
import renderer from 'react-test-renderer'
import PopupTabs from './PopupTabs'
import { POPUP_TABS } from '../utils/popupTabs'

describe('PopupTabs', () => {
  it('moves focus with arrow keys and activates the tab with Enter', () => {
    const onChange = jest.fn()
    const component = renderer.create(
      <PopupTabs activeTab="overview" onChange={onChange} />
    )
    const instance = component.getInstance()

    const preventDefault = jest.fn()
    instance.handleKeyDown({ key: 'ArrowRight', preventDefault }, 0)
    expect(preventDefault).toHaveBeenCalled()
    expect(instance.state.focusedIndex).toBe(1)

    instance.handleKeyDown({ key: 'ArrowLeft', preventDefault }, 0)
    expect(instance.state.focusedIndex).toBe(POPUP_TABS.length - 1)

    instance.handleKeyDown({ key: 'Enter', preventDefault }, 1)
    expect(preventDefault).toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledWith('sites')

    instance.handleKeyDown({ key: ' ' }, 3)
    expect(onChange).toHaveBeenCalledWith('service')
  })

  it('renders tab semantics for the active tab', () => {
    const component = renderer.create(
      <PopupTabs activeTab="compression" onChange={() => {}} />
    )
    const tabs = component.root.findAll(
      node => node.props && node.props.role === 'tab'
    )
    // Each tab item can be matched through Menu.Item and its rendered element.
    expect(tabs.length).toBeGreaterThanOrEqual(POPUP_TABS.length)
    const active = component.root.findByProps({ id: 'popup-tab-compression' })
    expect(active.props['aria-selected']).toBe(true)
    expect(active.props.tabIndex).toBe(0)
  })

  it('activates the clicked tab', () => {
    const onChange = jest.fn()
    const component = renderer.create(
      <PopupTabs activeTab="overview" onChange={onChange} />
    )
    component.getInstance().handleClick('sites')
    expect(onChange).toHaveBeenCalledWith('sites')
  })
})
