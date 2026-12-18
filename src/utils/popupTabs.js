export const POPUP_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'sites', label: 'Sites' },
  { id: 'compression', label: 'Compression' },
  { id: 'service', label: 'Service' }
]

export function normalizePopupTab(tab) {
  return POPUP_TABS.some(item => item.id === tab) ? tab : 'overview'
}

/**
 * Index the focus should move to for a keyboard event on the popup tab strip.
 * Returns null when the key does not navigate.
 */
export function nextPopupTabIndex(currentIndex, key, count = POPUP_TABS.length) {
  if (!count) return 0
  const index = Number.isInteger(currentIndex) && currentIndex >= 0 ? currentIndex : 0
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}
