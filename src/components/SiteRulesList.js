import React from 'react'
import { Input, Button, Label, Table, Dropdown, Icon } from 'semantic-ui-react'
import { normalizeRuleValue } from '../utils/siteRules'

const ROWS_PER_PAGE = 6

function clampPage(page, totalPages) {
  const safeTotal = Math.max(1, totalPages || 1)
  return Math.min(Math.max(1, page || 1), safeTotal)
}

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
      skippedPage: 1,
      showSkipped: props.skippedExpanded !== undefined ? !!props.skippedExpanded : false
    }
  }

  componentDidMount() {
    this.loadSkippedHosts()
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      this.storageChangedListener = (changes, areaName) => {
        if (areaName !== 'session' || !changes.skippedHosts) return
        const next = Array.isArray(changes.skippedHosts.newValue)
          ? changes.skippedHosts.newValue
          : []
        const totalPages = Math.max(1, Math.ceil(next.length / ROWS_PER_PAGE))
        this.setState(prevState => ({
          skippedHosts: next,
          skippedPage: clampPage(prevState.skippedPage, totalPages)
        }))
      }
      chrome.storage.onChanged.addListener(this.storageChangedListener)
    }
  }

  componentWillUnmount() {
    if (
      this.storageChangedListener &&
      typeof chrome !== 'undefined' &&
      chrome.storage &&
      chrome.storage.onChanged
    ) {
      chrome.storage.onChanged.removeListener(this.storageChangedListener)
    }
  }

  async loadSkippedHosts() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.session) return

    try {
      const result = await chrome.storage.session.get('skippedHosts')
      if (result && Array.isArray(result.skippedHosts)) {
        const totalPages = Math.max(1, Math.ceil(result.skippedHosts.length / ROWS_PER_PAGE))
        this.setState(prevState => ({
          skippedHosts: result.skippedHosts,
          skippedPage: clampPage(prevState.skippedPage, totalPages)
        }))
        return
      }
    } catch (e) {}

    try {
      if (chrome.runtime && chrome.runtime.sendMessage) {
        const response = await chrome.runtime.sendMessage({ action: 'getSkippedHosts' })
        if (response && Array.isArray(response.skippedHosts)) {
          this.setState({ skippedHosts: response.skippedHosts })
        }
      }
    } catch (e) {}
  }

  componentDidUpdate(prevProps) {
    if (prevProps.siteRules !== this.props.siteRules) {
      const rules = this.props.siteRules || []
      const totalPages = Math.max(1, Math.ceil(rules.length / ROWS_PER_PAGE))
      this.setState(prevState => ({
        rules,
        currentPage: clampPage(prevState.currentPage, totalPages)
      }))
    }

    if (
      prevProps.skippedExpanded !== this.props.skippedExpanded &&
      this.props.skippedExpanded !== undefined &&
      !!this.props.skippedExpanded !== this.state.showSkipped
    ) {
      this.setState({ showSkipped: !!this.props.skippedExpanded })
    }
  }

  handleNewValueChange = e => {
    this.setState({ newValue: e.target.value, validationError: null })
  }

  handleNewScopeChange = (e, { value }) => {
    this.setState({ newScope: value })
  }

  handleFilterChange = e => {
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

    const isDuplicate = this.state.rules.some(
      r => r.value.toLowerCase() === normalized && r.scope === newScope
    )

    if (isDuplicate) {
      this.setState({ validationError: 'This rule already exists' })
      return
    }

    if (this.props.onAdd) {
      this.props.onAdd(normalized, newScope)
    }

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
    const normalized = normalizeRuleValue(host, 'domain')
    if (normalized && this.props.onAdd) {
      this.props.onAdd(normalized, 'domain')
    }
  }

  handleRowKeyDown = (event, rule) => {
    if (!event || !rule) return
    if (event.key === 'Delete') {
      if (event.preventDefault) event.preventDefault()
      this.handleRemove(rule.value, rule.scope)
    }
  }

  handleKeyPress = e => {
    if (e.key === 'Enter') {
      this.handleAdd()
    }
  }

  getFilteredRules() {
    const { rules, filter } = this.state
    if (!filter) return rules || []

    const lowerFilter = filter.toLowerCase()
    return (rules || []).filter(r => r.value.toLowerCase().includes(lowerFilter))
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

  handleSkippedPageChange = (e, { activePage }) => {
    this.setState({ skippedPage: activePage })
  }

  toggleSkipped = () => {
    const next = !this.state.showSkipped
    this.setState({ showSkipped: next })
    if (typeof this.props.onSkippedExpandedChange === 'function') {
      this.props.onSkippedExpandedChange(next)
    }
  }

  renderPager(currentPage, totalPages, onChange) {
    return (
      <div className="rules-pager">
        {totalPages > 1 && (
          <Button.Group size="mini" basic>
            <Button
              type="button"
              icon="chevron left"
              aria-label="Previous page"
              title="Previous page"
              disabled={currentPage <= 1}
              onClick={e => onChange(e, { activePage: currentPage - 1 })}
            />
            <Button
              type="button"
              disabled
              content={`${currentPage} / ${totalPages}`}
            />
            <Button
              type="button"
              icon="chevron right"
              aria-label="Next page"
              title="Next page"
              disabled={currentPage >= totalPages}
              onClick={e => onChange(e, { activePage: currentPage + 1 })}
            />
          </Button.Group>
        )}
      </div>
    )
  }

  renderRulesView() {
    const { filter, currentPage } = this.state
    const filteredRules = this.getFilteredRules()
    const pagedRules = this.getPagedRules()
    const totalPages = Math.ceil(filteredRules.length / ROWS_PER_PAGE)
    const displayPage = clampPage(currentPage, totalPages)

    return (
      <div className="site-rules-view">
        <Table basic="very" compact unstackable className="site-rules-table site-rules-table-rules">
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Value</Table.HeaderCell>
              <Table.HeaderCell>Scope</Table.HeaderCell>
              <Table.HeaderCell className="rule-actions">Actions</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {pagedRules.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan="3" textAlign="center">
                  {filter ? 'No matching rules' : 'No rules added yet'}
                </Table.Cell>
              </Table.Row>
            ) : (
              pagedRules.map((rule, index) => (
                <Table.Row
                  key={`${rule.value}-${rule.scope}-${index}`}
                  className="site-rule-row"
                  tabIndex={0}
                  title={`${rule.value} — ${rule.scope === 'domain' ? 'domain' : 'host'} rule (press Delete to remove)`}
                  onKeyDown={event => this.handleRowKeyDown(event, rule)}
                >
                  <Table.Cell title={rule.value}>{rule.value}</Table.Cell>
                  <Table.Cell>
                    <Label size="mini" color={rule.scope === 'domain' ? 'blue' : 'green'}>
                      {rule.scope === 'domain' ? 'Domain' : 'Host'}
                    </Label>
                  </Table.Cell>
                  <Table.Cell className="rule-actions">
                    <Button
                      type="button"
                      icon
                      size="mini"
                      basic
                      negative
                      aria-label={`Remove rule for ${rule.value}`}
                      title={`Remove rule for ${rule.value}`}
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
        {this.renderPager(displayPage, totalPages, this.handlePageChange)}
      </div>
    )
  }

  renderSkippedView() {
    const { skippedHosts } = this.state
    const totalPages = Math.max(1, Math.ceil(skippedHosts.length / ROWS_PER_PAGE))
    const page = clampPage(this.state.skippedPage, totalPages)
    const start = (page - 1) * ROWS_PER_PAGE
    const pagedHosts = skippedHosts.slice(start, start + ROWS_PER_PAGE)

    return (
      <div className="site-rules-view">
        <Table basic="very" compact unstackable className="site-rules-table site-rules-table-skipped">
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Host</Table.HeaderCell>
              <Table.HeaderCell>Reason</Table.HeaderCell>
              <Table.HeaderCell className="rule-actions">Add</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {pagedHosts.map((entry, index) => {
              const host = (entry && entry.host) || ''
              const reason = (entry && entry.reason) || ''
              return (
                <Table.Row
                  key={`${host}-${index}`}
                  className="site-rule-row"
                  title={`${host} — ${reason}`}
                >
                  <Table.Cell title={host}>{host}</Table.Cell>
                  <Table.Cell title={reason}>{reason}</Table.Cell>
                  <Table.Cell className="rule-actions">
                    <Button
                      type="button"
                      size="mini"
                      primary
                      content="Add"
                      title={`Add ${host} as a domain rule`}
                      onClick={() => this.handleAddFromSkipped(host, reason)}
                    />
                  </Table.Cell>
                </Table.Row>
              )
            })}
          </Table.Body>
        </Table>
        {this.renderPager(page, totalPages, this.handleSkippedPageChange)}
      </div>
    )
  }

  render() {
    const {
      newValue,
      newScope,
      validationError,
      filter,
      skippedHosts,
      showSkipped
    } = this.state
    const showSkippedEffective = showSkipped && skippedHosts.length > 0

    return (
      <div className="popup-panel sites-panel">
        <div className="site-rule-add">
          <Input
            className="site-rule-input"
            fluid
            value={newValue}
            onChange={this.handleNewValueChange}
            onKeyPress={this.handleKeyPress}
            placeholder="Add hostname or URL (e.g., example.com)"
            aria-label="Add site rule"
            error={!!validationError}
          />
          <Dropdown
            className="site-rule-scope"
            selection
            compact
            options={[
              { key: 'host', value: 'host', text: 'Host only' },
              { key: 'domain', value: 'domain', text: 'Domain + subdomains' }
            ]}
            value={newScope}
            onChange={this.handleNewScopeChange}
            aria-label="Rule scope"
            title="Choose host only or domain + subdomains"
          />
          <Button
            type="button"
            primary
            className="site-rule-add-button"
            onClick={this.handleAdd}
            disabled={!newValue.trim()}
            content="Add"
            title="Add site rule"
          />
        </div>

        <div className="site-rule-filter-row">
          <Input
            className="site-rule-filter"
            fluid
            value={filter}
            onChange={this.handleFilterChange}
            placeholder="Filter rules..."
            aria-label="Filter site rules"
          />
          <Button
            type="button"
            size="mini"
            className={`skipped-toggle${showSkippedEffective ? ' active' : ''}`}
            basic={!showSkippedEffective}
            primary={showSkippedEffective}
            onClick={this.toggleSkipped}
            disabled={skippedHosts.length === 0}
            content={`Skipped (${skippedHosts.length})`}
            title={
              skippedHosts.length === 0
                ? 'No hosts were skipped automatically this session'
                : `Show hosts skipped automatically this session (${skippedHosts.length})`
            }
          />
        </div>

        <div className="site-rule-error" title={validationError || ''}>
          {validationError || ''}
        </div>

        <div className="site-rules-area">
          {showSkippedEffective ? this.renderSkippedView() : this.renderRulesView()}
        </div>
      </div>
    )
  }
}
