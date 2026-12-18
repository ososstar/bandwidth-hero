import { POPUP_TABS, normalizePopupTab, nextPopupTabIndex } from './popupTabs'

describe('popup tab helpers', () => {
  it('normalizes unknown or missing tab ids to overview', () => {
    expect(POPUP_TABS.map(tab => tab.id)).toEqual([
      'overview',
      'sites',
      'compression',
      'service'
    ])
    expect(normalizePopupTab('sites')).toBe('sites')
    expect(normalizePopupTab('unknown')).toBe('overview')
    expect(normalizePopupTab(undefined)).toBe('overview')
  })

  it('wraps left/right and up/down arrow navigation', () => {
    expect(nextPopupTabIndex(0, 'ArrowRight', 4)).toBe(1)
    expect(nextPopupTabIndex(3, 'ArrowRight', 4)).toBe(0)
    expect(nextPopupTabIndex(0, 'ArrowLeft', 4)).toBe(3)
    expect(nextPopupTabIndex(2, 'ArrowUp', 4)).toBe(1)
    expect(nextPopupTabIndex(1, 'ArrowDown', 4)).toBe(2)
  })

  it('supports Home and End and ignores unrelated keys', () => {
    expect(nextPopupTabIndex(2, 'Home', 4)).toBe(0)
    expect(nextPopupTabIndex(0, 'End', 4)).toBe(3)
    expect(nextPopupTabIndex(1, 'Enter', 4)).toBeNull()
    expect(nextPopupTabIndex(1, 'Tab', 4)).toBeNull()
    expect(nextPopupTabIndex(1, 'a', 4)).toBeNull()
  })
})
