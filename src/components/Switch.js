import React from 'react'

export default function Switch({ checked, onChange, label, labelledBy, className }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked ? 'true' : 'false'}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      className={`switch${checked ? ' switch-on' : ''} ${className || ''}`.trim()}
      onClick={onChange}
    >
      <span className="switch-knob" />
    </button>
  )
}
