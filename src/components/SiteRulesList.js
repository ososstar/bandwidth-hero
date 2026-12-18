import React from 'react'
import { Form, Input, Button, Label, Table, Dropdown, Message, Icon, Accordion } from 'semantic-ui-react'
import { normalizeRuleValue, registrableDomain } from '../utils/siteRules'

const ROWS_PER_PAGE = 6

export default class SiteRulesList extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      rules: props.siteRules || [],
      filter: '',
      newValue: '',
      newScope: 'host',
      validationError: null,
      currentPage: 1,
      skippedHosts: [],
      showSkipped: false
    }
    this.loadSkippedHosts()
  }

  async loadSkippedHosts() {
    // Guard: chrome may not be defined in test environment
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session) {
      try {
        // Try to read from chrome.storage.session directly
        const result = await chrome.storage.session.get('skippedHosts')
        if (result && result.skippedHosts && Array.isArray(result.skippedHosts)) {
          this.setState({ skippedHosts: result.skippedHosts })
          return
        }
      } catch (e) {
        console.log('Could not read skippedHosts from session:', e)
      }
      
      // Try via background message
      try {
        if (chrome.runtime && chrome.runtime.sendMessage) {
          const response = await chrome.runtime.sendMessage({ action: 'getSkippedHosts' })
          if (response && response.skippedHosts) {
            this.setState({ skippedHosts: response.skippedHosts })
          }
        }
      } catch (e) {
        // Could be in popup context where sendMessage isn't available
        console.log('Could not fetch skippedHosts via message:', e)
      }
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.siteRules !== this.props.siteRules) {
      this.setState({ rules: this.props.siteRules || [] })
    }
  }

  handleNewValueChange = (e) => {
    this.setState({ newValue: e.target.value, validationError: null })
  }

  handleNewScopeChange = (e, { value }) => {
    this.setState({ newScope: value })
  }

  handleFilterChange = (e) => {
    this.setState({ filter: e.target.value, currentPage: 1 })
  }

  handleAdd = () => {
    const { newValue, newScope } = this.state
    
    if (!newValue.trim()) {
      this.setState({ validationError: 'Please enter a hostname' })
      return
    }

    const normalized = normalizeRuleValue(newValue, newScope)
    if (!normalized) {
      this.setState({ validationError: 'Invalid hostname or URL' })
      return
    }

    // Check for duplicates
    const isDuplicate = this.state.rules.some(
      r => r.value.toLowerCase() === normalized && r.scope === newScope
    )
    
    if (isDuplicate) {
      this.setState({ validationError: 'This rule already exists' })
      return
    }

    // Call onAdd if provided
    if (this.props.onAdd) {
      this.props.onAdd(normalized, newScope)
    }

    // Clear input
    this.setState({
      newValue: '',
      newScope: 'host',
      validationError: null
    })
  }

  handleRemove = (value, scope) => {
    if (this.props.onRemove) {
      this.props.onRemove(value, scope)
    }
  }

  handleAddFromSkipped = (host, reason) => {
    // For skipped hosts, default to domain scope
    const normalized = normalizeRuleValue(host, 'domain')
    if (normalized) {
      if (this.props.onAdd) {
        this.props.onAdd(normalized, 'domain')
      }
    }
  }

  handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      this.handleAdd()
    }
  }

  getFilteredRules() {
    const { rules, filter } = this.state
    if (!filter) return rules
    
    const lowerFilter = filter.toLowerCase()
    return rules.filter(
      r => r.value.toLowerCase().includes(lowerFilter)
    )
  }

  getPagedRules() {
    const filtered = this.getFilteredRules()
    const { currentPage } = this.state
    const startIndex = (currentPage - 1) * ROWS_PER_PAGE
    return filtered.slice(startIndex, startIndex + ROWS_PER_PAGE)
  }

  handlePageChange = (e, { activePage }) => {
    this.setState({ currentPage: activePage })
  }

  toggleSkipped = () => {
    this.setState(prevState => ({ showSkipped: !prevState.showSkipped }))
  }

  render() {
    const { rules, newValue, newScope, validationError, filter, currentPage, skippedHosts, showSkipped } = this.state
    const filteredRules = this.getFilteredRules()
    const pagedRules = this.getPagedRules()
    const totalPages = Math.ceil(filteredRules.length / ROWS_PER_PAGE)

    return (
      <div>
        <Form>
          <Form.Field>
            <label>Add Site Rule</label>
            <Input
              fluid
              value={newValue}
              onChange={this.handleNewValueChange}
              onKeyPress={this.handleKeyPress}
              placeholder="Enter hostname or URL (e.g., example.com)"
              error={!!validationError}
            />
            {validationError && (
              <Message negative size="tiny" content={validationError} />
            )}
          </Form.Field>
          <Form.Field inline>
            <label>Scope:</label>
            <Dropdown
              selection
              options={[
                { key: 'host', value: 'host', text: 'Host only' },
                { key: 'domain', value: 'domain', text: 'Domain + subdomains' }
              ]}
              value={newScope}
              onChange={this.handleNewScopeChange}
            />
            <Button
              primary
              onClick={this.handleAdd}
              disabled={!newValue.trim()}
              content="Add"
            />
          </Form.Field>
          
          <Form.Field>
            <label>Filter:</label>
            <Input
              fluid
              value={filter}
              onChange={this.handleFilterChange}
              placeholder="Filter rules..."
            />
          </Form.Field>
        </Form>

        <Table basic="very" compact>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Value</Table.HeaderCell>
              <Table.HeaderCell>Scope</Table.HeaderCell>
              <Table.HeaderCell>Actions</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {pagedRules.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan="3" textAlign="center">
                  No rules added yet
                </Table.Cell>
              </Table.Row>
            ) : (
              pagedRules.map((rule, index) => (
                <Table.Row key={`${rule.value}-${rule.scope}-${index}`}>
                  <Table.Cell>{rule.value}</Table.Cell>
                  <Table.Cell>
                    <Label size="tiny" color={rule.scope === 'domain' ? 'blue' : 'green'}>{
                      rule.scope === 'domain' ? 'Domain' : 'Host'
                    }</Label>
                  </Table.Cell>
                  <Table.Cell>
                    <Button
                      icon
                      size="tiny"
                      basic
                      negative
                      onClick={() => this.handleRemove(rule.value, rule.scope)}
                    >
                      <Icon name="delete" />
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table>

        {totalPages > 1 && (
          <Button.Group size="mini" basic>
            <Button
              icon="chevron left"
              disabled={currentPage <= 1}
              onClick={e => this.handlePageChange(e, { activePage: currentPage - 1 })}
            />
            <Button disabled content={`${currentPage} / ${totalPages}`} />
            <Button
              icon="chevron right"
              disabled={currentPage >= totalPages}
              onClick={e => this.handlePageChange(e, { activePage: currentPage + 1 })}
            />
          </Button.Group>
        )}

        {skippedHosts.length > 0 && (
          <div style={{ marginTop: '1em' }}>
            <Accordion>
              <Accordion.Title active={showSkipped} onClick={this.toggleSkipped}>
                <Icon name="dropdown" />
                Skipped automatically this session ({skippedHosts.length})
              </Accordion.Title>
              <Accordion.Content active={showSkipped}>
                <Table basic="very" compact>
                  <Table.Header>
                    <Table.Row>
                      <Table.HeaderCell>Host</Table.HeaderCell>
                      <Table.HeaderCell>Reason</Table.HeaderCell>
                      <Table.HeaderCell>Actions</Table.HeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {skippedHosts.slice(0, 20).map((entry, index) => (
                      <Table.Row key={index}>
                        <Table.Cell>{entry.host}</Table.Cell>
                        <Table.Cell>{entry.reason}</Table.Cell>
                        <Table.Cell>
                          <Button
                            size="tiny"
                            primary
                            onClick={() => this.handleAddFromSkipped(entry.host, entry.reason)}
                          >
                            Add as rule
                          </Button>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                    {skippedHosts.length > 20 && (
                      <Table.Row>
                        <Table.Cell colSpan="3" textAlign="center">
                          ... and {skippedHosts.length - 20} more
                        </Table.Cell>
                      </Table.Row>
                    )}
                  </Table.Body>
                </Table>
              </Accordion.Content>
            </Accordion>
          </div>
        )}
      </div>
    )
  }
}
