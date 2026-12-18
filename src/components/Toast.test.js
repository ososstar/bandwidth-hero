import React from 'react'
import renderer from 'react-test-renderer'
import Toast from './Toast'

const toast = {
  id: 1,
  message: 'Saved — applies to newly loaded images',
  undo: jest.fn()
}

describe('Toast', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    toast.undo.mockClear()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('renders the message and calls the undo action', () => {
    const onUndo = jest.fn()
    const component = renderer.create(
      <Toast toast={toast} onUndo={onUndo} onDismiss={() => {}} />
    )

    const undo = component.root.findByProps({ className: 'toast-undo' })
    expect(undo.props.children).toBe('Undo')
    undo.props.onClick()
    expect(onUndo).toHaveBeenCalled()
    component.unmount()
  })

  it('dismisses itself after five seconds and clears the timer on unmount', () => {
    const onDismiss = jest.fn()
    const component = renderer.create(
      <Toast toast={toast} onUndo={() => {}} onDismiss={onDismiss} />
    )

    jest.advanceTimersByTime(4999)
    expect(onDismiss).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1)
    expect(onDismiss).toHaveBeenCalledWith(1)

    const unmounted = jest.fn()
    const second = renderer.create(
      <Toast toast={{ ...toast, id: 2 }} onUndo={() => {}} onDismiss={unmounted} />
    )
    second.unmount()
    jest.advanceTimersByTime(5000)
    expect(unmounted).not.toHaveBeenCalled()
    component.unmount()
  })

  it('renders nothing without a toast', () => {
    const component = renderer.create(
      <Toast toast={null} onUndo={() => {}} onDismiss={() => {}} />
    )
    expect(component.toJSON()).toBeNull()
  })
})
