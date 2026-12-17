import { Component, type ReactNode } from 'react'
import { errorReason, startAnalytics, track } from '../lib/analytics'

interface Props {
  children: ReactNode
}

interface State {
  crashed: boolean
}

/** Catches a crash anywhere below it and shows a calm way back instead of a blank page. */
export class ErrorScreen extends Component<Props, State> {
  state: State = { crashed: false }

  static getDerivedStateFromError(): State {
    return { crashed: true }
  }

  componentDidCatch(error: unknown) {
    track('app_crashed', { reason: errorReason(error) })
    // A crash on first render unmounts the consent note before it starts analytics.
    startAnalytics()
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <main className="error-screen">
        <h1>Something went wrong</h1>
        <p>Your collages are still saved in this browser.</p>
        <div className="error-actions">
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload
          </button>
          <a className="link-btn" href="/canvas">
            Back to your collages
          </a>
        </div>
      </main>
    )
  }
}
