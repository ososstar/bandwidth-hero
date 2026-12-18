import React from 'react'
import SiteRulesList from './SiteRulesList'
import renderer from 'react-test-renderer'

// Mock chrome.storage for the component
const mockChrome = {
  storage: {
    session: {
      get: jest.fn().mockResolvedValue({ skippedHosts: [] })
    }
  },
  runtime: {
    sendMessage: jest.fn().mockResolvedValue({ skippedHosts: [] })
  }
}

global.chrome = mockChrome

describe('SiteRulesList', () => {
  const onAdd = jest.fn()
  const onRemove = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('renders empty list correctly', () => {
    const tree = renderer.create(
      <SiteRulesList siteRules={[]} onAdd={onAdd} onRemove={onRemove} />
    ).toJSON()
    expect(tree).toMatchSnapshot()
  })

  it('renders list with rules', () => {
    const siteRules = [
      { value: 'example.com', scope: 'domain', added: 1000 },
      { value: 'google.com', scope: 'host', added: 2000 },
      { value: 'news.bbc.co.uk', scope: 'host', added: 3000 },
      { value: 'bbc.co.uk', scope: 'domain', added: 4000 },
      { value: 'github.com', scope: 'domain', added: 5000 },
      { value: 'api.github.com', scope: 'host', added: 6000 },
      { value: 'test1.com', scope: 'host', added: 7000 },
      { value: 'test2.com', scope: 'domain', added: 8000 },
      { value: 'test3.com', scope: 'host', added: 9000 },
      { value: 'test4.com', scope: 'domain', added: 10000 },
      { value: 'test5.com', scope: 'host', added: 11000 },
      { value: 'test6.com', scope: 'domain', added: 12000 },
      { value: 'test7.com', scope: 'host', added: 13000 },
      { value: 'test8.com', scope: 'domain', added: 14000 }
    ]
    const tree = renderer.create(
      <SiteRulesList siteRules={siteRules} onAdd={onAdd} onRemove={onRemove} />
    ).toJSON()
    expect(tree).toMatchSnapshot()
  })

  it('handles filtering', () => {
    const siteRules = [
      { value: 'example.com', scope: 'domain', added: 1000 },
      { value: 'google.com', scope: 'host', added: 2000 },
      { value: 'github.com', scope: 'domain', added: 3000 }
    ]
    
    const component = renderer.create(
      <SiteRulesList siteRules={siteRules} onAdd={onAdd} onRemove={onRemove} />
    )
    
    const instance = component.getInstance()
    instance.setState({ filter: 'google' })
    
    expect(instance.getFilteredRules()).toHaveLength(1)
    expect(instance.getFilteredRules()[0].value).toBe('google.com')
  })

  it('handles pagination with 14 rules', () => {
    const siteRules = Array.from({ length: 14 }, (_, i) => ({
      value: `test${i + 1}.com`,
      scope: i % 2 === 0 ? 'host' : 'domain',
      added: 1000 + i
    }))
    
    const component = renderer.create(
      <SiteRulesList siteRules={siteRules} onAdd={onAdd} onRemove={onRemove} />
    )
    
    const instance = component.getInstance()
    
    // Should have 2 pages (14 rules / 6 per page = 3 pages, but 14/6 = 2.33 so 3 pages)
    const filtered = instance.getFilteredRules()
    expect(filtered).toHaveLength(14)
    
    const paged1 = instance.getPagedRules()
    expect(paged1).toHaveLength(6) // First page: 6 items
    
    instance.setState({ currentPage: 2 })
    const paged2 = instance.getPagedRules()
    expect(paged2).toHaveLength(6) // Second page: 6 items
    
    instance.setState({ currentPage: 3 })
    const paged3 = instance.getPagedRules()
    expect(paged3).toHaveLength(2) // Third page: 2 items
  })

  it('validates input correctly', () => {
    const component = renderer.create(
      <SiteRulesList siteRules={[]} onAdd={onAdd} onRemove={onRemove} />
    )
    
    const instance = component.getInstance()
    
    // Test invalid inputs
    instance.handleNewValueChange({ target: { value: 'invalid..hostname' } })
    instance.handleAdd()
    expect(instance.state.validationError).toBe('Invalid hostname or URL')
    expect(onAdd).not.toHaveBeenCalled()
    
    // Test empty input
    instance.setState({ newValue: '', validationError: null })
    instance.handleAdd()
    expect(instance.state.validationError).toBe('Please enter a hostname')
    expect(onAdd).not.toHaveBeenCalled()
    
    // Test valid input
    instance.setState({ newValue: 'example.com', validationError: null })
    instance.handleAdd()
    expect(instance.state.validationError).toBeNull()
    expect(onAdd).toHaveBeenCalledWith('example.com', 'host')
  })

  it('handles scope selection', () => {
    const component = renderer.create(
      <SiteRulesList siteRules={[]} onAdd={onAdd} onRemove={onRemove} />
    )
    
    const instance = component.getInstance()
    
    instance.setState({ newValue: 'example.com' })
    instance.handleNewScopeChange(null, { value: 'domain' })
    instance.handleAdd()
    
    expect(onAdd).toHaveBeenCalledWith('example.com', 'domain')
  })

  it('prevents duplicate rules', () => {
    const siteRules = [
      { value: 'example.com', scope: 'host', added: 1000 }
    ]
    
    const component = renderer.create(
      <SiteRulesList siteRules={siteRules} onAdd={onAdd} onRemove={onRemove} />
    )
    
    const instance = component.getInstance()
    
    instance.setState({ newValue: 'example.com', validationError: null })
    instance.handleAdd()
    
    expect(instance.state.validationError).toBe('This rule already exists')
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('handles remove action', () => {
    const siteRules = [
      { value: 'example.com', scope: 'host', added: 1000 }
    ]
    
    const component = renderer.create(
      <SiteRulesList siteRules={siteRules} onAdd={onAdd} onRemove={onRemove} />
    )
    
    const instance = component.getInstance()
    instance.handleRemove('example.com', 'host')
    
    expect(onRemove).toHaveBeenCalledWith('example.com', 'host')
  })
})
