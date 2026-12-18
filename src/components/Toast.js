import React from 'react'

/**
 * Small transient status toast. Expires after 5 seconds unless a new toast
 * replaces it; the Undo button runs the change's rollback action.
 */
export default class Toast extends React.Component {
  static defaultProps = {
    duration: 5000
  }

  componentDidMount() {
    this.schedule()
  }

  componentDidUpdate(prevProps) {
    if (prevProps.toast !== this.props.toast) {
      this.clear()
      this.schedule()
    }
  }

  componentWillUnmount() {
    this.clear()
  }

  clear() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  schedule() {
    const { toast, duration, onDismiss } = this.props
    if (!toast) return
    this.timer = setTimeout(() => {
      this.timer = null
      if (typeof onDismiss === 'function') onDismiss(toast.id)
    }, duration)
  }

  render() {
    const { toast, onUndo } = this.props
    if (!toast) return null

    return (
      <div className="popup-toast" role="status" aria-live="polite">
        <span className="toast-message" title={toast.message}>
          {toast.message}
        </span>
        {typeof toast.undo === 'function' && (
          <button
            type="button"
            className="toast-undo"
            title="Undo this change"
            onClick={() => {
              if (typeof onUndo === 'function') onUndo()
            }}
          >
            Undo
          </button>
        )}
      </div>
    )
  }
}
