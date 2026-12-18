import React from 'react'

/**
 * Radiogroup rendered as a segmented control. One segment is in the tab order
 * (roving tabindex); arrow keys move the selection like native radios.
 */
export default class Segmented extends React.Component {
  buttons = []

  handleKeyDown = (event, index) => {
    const { options, onChange, disabled } = this.props
    if (disabled || !options.length) return
    let next = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % options.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (index - 1 + options.length) % options.length
    } else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = options.length - 1
    if (next === null) return
    event.preventDefault()
    onChange(options[next].value)
    if (this.buttons[next] && this.buttons[next].focus) this.buttons[next].focus()
  }

  render() {
    const { options, value, onChange, onPreview, disabled, ariaLabel, labelledBy, className } = this.props
    const preview = (option, on) => {
      if (onPreview && !disabled) onPreview(on && option.value !== value ? option.value : null)
    }
    const selected = options.findIndex(option => option.value === value)
    const tabbable = selected === -1 ? 0 : selected
    return (
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        className={`segmented segmented-${options.length} ${className || ''}`.trim()}
        style={{ '--seg-n': options.length, '--seg-i': Math.max(selected, 0) }}
      >
        {selected !== -1 && <span className="seg-thumb" aria-hidden="true" />}
        {options.map((option, index) => {
          const checked = index === selected
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked ? 'true' : 'false'}
              className={`seg${checked ? ' seg-on' : ''}`}
              tabIndex={index === tabbable ? 0 : -1}
              disabled={disabled}
              ref={el => {
                this.buttons[index] = el
              }}
              onClick={() => onChange(option.value)}
              onMouseEnter={() => preview(option, true)}
              onMouseLeave={() => preview(option, false)}
              onFocus={() => preview(option, true)}
              onBlur={() => preview(option, false)}
              onKeyDown={event => this.handleKeyDown(event, index)}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    )
  }
}
