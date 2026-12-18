import { PRIVATE_NETWORK_URL } from './rules'

const PRIVATE_NETWORK_RE = new RegExp(PRIVATE_NETWORK_URL, 'i')

/**
 * Check if an URL is localhost or part of a private IP. If it is private we
 * can't reach it with our proxy. So we should skip compressing those URLs.
 */
export default url => {
  if (url === 'localhost') return true
  return typeof url === 'string' && PRIVATE_NETWORK_RE.test(url)
}
