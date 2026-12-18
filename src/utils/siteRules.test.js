import {
  registrableDomain,
  normalizeRuleValue,
  matchingRule,
  addRule,
  removeRule
} from './siteRules'

describe('registrableDomain', () => {
  it('returns null for null/undefined input', () => {
    expect(registrableDomain(null)).toBeNull()
    expect(registrableDomain(undefined)).toBeNull()
    expect(registrableDomain('')).toBeNull()
  })

  it('returns IPv4 addresses as-is', () => {
    expect(registrableDomain('127.0.0.1')).toBe('127.0.0.1')
    expect(registrableDomain('192.168.1.1')).toBe('192.168.1.1')
  })

  it('returns IPv6 addresses as-is', () => {
    expect(registrableDomain('::1')).toBe('::1')
    expect(registrableDomain('[::1]')).toBe('[::1]')
    expect(registrableDomain('2001:db8::1')).toBe('2001:db8::1')
  })

  it('returns single-label hostnames as-is', () => {
    expect(registrableDomain('localhost')).toBe('localhost')
    expect(registrableDomain('intranet')).toBe('intranet')
  })

  it('extracts registrable domain for news.bbc.co.uk -> bbc.co.uk', () => {
    expect(registrableDomain('news.bbc.co.uk')).toBe('bbc.co.uk')
    expect(registrableDomain('www.bbc.co.uk')).toBe('bbc.co.uk')
    expect(registrableDomain('bbc.co.uk')).toBe('bbc.co.uk')
  })

  it('extracts registrable domain for subdomains of co.uk', () => {
    expect(registrableDomain('sports.bbc.co.uk')).toBe('bbc.co.uk')
    expect(registrableDomain('a.b.c.example.com')).toBe('example.com')
  })

  it('handles mixed case by returning lowercase', () => {
    expect(registrableDomain('News.BBC.Co.UK')).toBe('bbc.co.uk')
    expect(registrableDomain('EXAMPLE.COM')).toBe('example.com')
  })
})

describe('normalizeRuleValue', () => {
  it('returns null for invalid input', () => {
    expect(normalizeRuleValue(null)).toBeNull()
    expect(normalizeRuleValue(undefined)).toBeNull()
    expect(normalizeRuleValue('')).toBeNull()
    expect(normalizeRuleValue('   ')).toBeNull()
  })

  it('strips scheme from URLs', () => {
    expect(normalizeRuleValue('https://example.com')).toBe('example.com')
    expect(normalizeRuleValue('http://example.com')).toBe('example.com')
    expect(normalizeRuleValue('HTTP://EXAMPLE.COM')).toBe('example.com')
    expect(normalizeRuleValue('ftp://example.com')).toBe('example.com')
  })

  it('strips path and query string', () => {
    expect(normalizeRuleValue('https://example.com/path')).toBe('example.com')
    expect(normalizeRuleValue('https://example.com/path?query=1')).toBe('example.com')
    expect(normalizeRuleValue('https://example.com/path#hash')).toBe('example.com')
    expect(normalizeRuleValue('https://example.com:8080/path')).toBe('example.com')
  })

  it('strips port', () => {
    expect(normalizeRuleValue('example.com:8080')).toBe('example.com')
    expect(normalizeRuleValue('example.com:80')).toBe('example.com')
  })

  it('returns lowercase', () => {
    expect(normalizeRuleValue('EXAMPLE.COM')).toBe('example.com')
    expect(normalizeRuleValue('Example.Com')).toBe('example.com')
    expect(normalizeRuleValue('WWW.EXAMPLE.COM')).toBe('www.example.com')
  })

  it('for host scope, keeps www. as part of hostname', () => {
    // For host scope, www. is part of the exact hostname
    expect(normalizeRuleValue('www.example.com', 'host')).toBe('www.example.com')
    expect(normalizeRuleValue('https://www.example.com', 'host')).toBe('www.example.com')
    expect(normalizeRuleValue('news.bbc.co.uk', 'host')).toBe('news.bbc.co.uk')
  })

  it('for domain scope, removes leading www.', () => {
    // For domain scope, www. is stripped
    expect(normalizeRuleValue('www.example.com', 'domain')).toBe('example.com')
  })

  it('for domain scope, removes leading *. and extracts registrable domain', () => {
    expect(normalizeRuleValue('*.example.com', 'domain')).toBe('example.com')
    expect(normalizeRuleValue('*.bbc.co.uk', 'domain')).toBe('bbc.co.uk')
    expect(normalizeRuleValue('news.bbc.co.uk', 'domain')).toBe('bbc.co.uk')
  })

  it('for domain scope, removes www. and extracts registrable domain', () => {
    expect(normalizeRuleValue('www.example.com', 'domain')).toBe('example.com')
  })

  it('returns null for invalid hostnames', () => {
    expect(normalizeRuleValue('example..com')).toBeNull()
    expect(normalizeRuleValue('.example.com')).toBeNull()
    expect(normalizeRuleValue('example.com.')).toBeNull()
    expect(normalizeRuleValue('http://')).toBeNull()
    expect(normalizeRuleValue('://example.com')).toBeNull()
  })

  it('for domain scope, requires at least one dot (except localhost and IPs)', () => {
    expect(normalizeRuleValue('localhost', 'domain')).toBe('localhost')
    expect(normalizeRuleValue('127.0.0.1', 'domain')).toBe('127.0.0.1')
    expect(normalizeRuleValue('example', 'domain')).toBeNull()
    expect(normalizeRuleValue('intranet', 'domain')).toBeNull()
  })

  it('handles complex pasted URLs', () => {
    expect(normalizeRuleValue('https://www.google.com/search?q=test#top', 'host')).toBe('www.google.com')
    expect(normalizeRuleValue('http://sub.domain.co.uk:8080/path/to/page.html', 'domain')).toBe('domain.co.uk')
  })
})

describe('matchingRule', () => {
  const rules = [
    { value: 'example.com', scope: 'domain', added: 1000 },
    { value: 'google.com', scope: 'host', added: 2000 },
    { value: 'news.bbc.co.uk', scope: 'host', added: 3000 },
    { value: 'bbc.co.uk', scope: 'domain', added: 4000 }
  ]

  it('returns null for invalid input', () => {
    expect(matchingRule(null, rules)).toBeNull()
    expect(matchingRule('not-a-url', rules)).toBeNull()
    expect(matchingRule('https://example.com', null)).toBeNull()
    expect(matchingRule('https://example.com', [])).toBeNull()
  })

  it('matches host rules exactly', () => {
    const result = matchingRule('https://google.com/page', rules)
    expect(result).toEqual({ value: 'google.com', scope: 'host', added: 2000 })
  })

  it('does not match host rule for subdomain', () => {
    const result = matchingRule('https://mail.google.com/page', rules)
    // mail.google.com != google.com (host scope requires exact match)
    expect(result).toBeNull()
  })

  it('matches domain rules for exact hostname', () => {
    const result = matchingRule('https://example.com/page', rules)
    expect(result).toEqual({ value: 'example.com', scope: 'domain', added: 1000 })
  })

  it('matches domain rules for subdomains', () => {
    const result = matchingRule('https://mail.example.com/page', rules)
    expect(result).toEqual({ value: 'example.com', scope: 'domain', added: 1000 })
    
    const result2 = matchingRule('https://a.b.c.example.com/page', rules)
    expect(result2).toEqual({ value: 'example.com', scope: 'domain', added: 1000 })
  })

  it('matches host rule for news.bbc.co.uk', () => {
    const result = matchingRule('https://news.bbc.co.uk/page', rules)
    expect(result).toEqual({ value: 'news.bbc.co.uk', scope: 'host', added: 3000 })
  })

  it('matches domain rule for bbc.co.uk and subdomains', () => {
    const result = matchingRule('https://bbc.co.uk/page', rules)
    expect(result).toEqual({ value: 'bbc.co.uk', scope: 'domain', added: 4000 })
    
    const result2 = matchingRule('https://www.bbc.co.uk/page', rules)
    expect(result2).toEqual({ value: 'bbc.co.uk', scope: 'domain', added: 4000 })
    
    // news.bbc.co.uk matches the host rule first (more specific)
    const result3 = matchingRule('https://news.bbc.co.uk/page', rules)
    expect(result3).toEqual({ value: 'news.bbc.co.uk', scope: 'host', added: 3000 })
  })

  it('is case-insensitive', () => {
    const result = matchingRule('https://EXAMPLE.COM/page', rules)
    expect(result).toEqual({ value: 'example.com', scope: 'domain', added: 1000 })
  })

  it('returns the first matching rule', () => {
    // If we have both host and domain rules for the same value, returns the first one
    const rules2 = [
      { value: 'example.com', scope: 'host', added: 1000 },
      { value: 'example.com', scope: 'domain', added: 2000 }
    ]
    const result = matchingRule('https://example.com/page', rules2)
    expect(result).toEqual({ value: 'example.com', scope: 'host', added: 1000 })
  })
})

describe('addRule', () => {
  it('adds a new rule to empty array', () => {
    const result = addRule([], 'example.com', 'host')
    expect(result).toEqual([{ value: 'example.com', scope: 'host', added: expect.any(Number) }])
  })

  it('adds a new rule to existing array', () => {
    const rules = [{ value: 'google.com', scope: 'host', added: 1000 }]
    const result = addRule(rules, 'example.com', 'domain')
    expect(result).toHaveLength(2)
    expect(result[1]).toEqual({ value: 'example.com', scope: 'domain', added: expect.any(Number) })
  })

  it('does not duplicate existing rule', () => {
    const rules = [{ value: 'example.com', scope: 'host', added: 1000 }]
    const result = addRule(rules, 'example.com', 'host')
    expect(result).toHaveLength(1)
    expect(result).toEqual(rules)
  })

  it('allows same value with different scope', () => {
    const rules = [{ value: 'example.com', scope: 'host', added: 1000 }]
    const result = addRule(rules, 'example.com', 'domain')
    expect(result).toHaveLength(2)
  })

  it('normalizes value to lowercase', () => {
    const result = addRule([], 'EXAMPLE.COM', 'host')
    expect(result[0].value).toBe('example.com')
  })

  it('handles null/undefined rules', () => {
    expect(addRule(null, 'example.com', 'host')).toEqual([{ value: 'example.com', scope: 'host', added: expect.any(Number) }])
    expect(addRule(undefined, 'example.com', 'host')).toEqual([{ value: 'example.com', scope: 'host', added: expect.any(Number) }])
  })

  it('returns rules unchanged for invalid value', () => {
    const rules = [{ value: 'example.com', scope: 'host', added: 1000 }]
    expect(addRule(rules, null, 'host')).toEqual(rules)
    expect(addRule(rules, '', 'host')).toEqual(rules)
  })
})

describe('removeRule', () => {
  it('removes a rule by value and scope', () => {
    const rules = [
      { value: 'example.com', scope: 'host', added: 1000 },
      { value: 'google.com', scope: 'domain', added: 2000 }
    ]
    const result = removeRule(rules, 'example.com', 'host')
    expect(result).toHaveLength(1)
    expect(result[0]).toEqual({ value: 'google.com', scope: 'domain', added: 2000 })
  })

  it('does not remove rule with different scope', () => {
    const rules = [
      { value: 'example.com', scope: 'host', added: 1000 },
      { value: 'example.com', scope: 'domain', added: 2000 }
    ]
    const result = removeRule(rules, 'example.com', 'host')
    expect(result).toHaveLength(1)
    expect(result[0]).toEqual({ value: 'example.com', scope: 'domain', added: 2000 })
  })

  it('handles null/undefined rules', () => {
    expect(removeRule(null, 'example.com', 'host')).toEqual([])
    expect(removeRule(undefined, 'example.com', 'host')).toEqual([])
  })

  it('returns rules unchanged if rule not found', () => {
    const rules = [{ value: 'example.com', scope: 'host', added: 1000 }]
    const result = removeRule(rules, 'google.com', 'host')
    expect(result).toEqual(rules)
  })

  it('is case-insensitive', () => {
    const rules = [{ value: 'example.com', scope: 'host', added: 1000 }]
    const result = removeRule(rules, 'EXAMPLE.COM', 'host')
    expect(result).toHaveLength(0)
  })
})
