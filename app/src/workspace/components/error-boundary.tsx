/**
 * View error boundary — OWNER: W3c workspace-shell.
 * Isolates a single leaf's view: if a view (editor, graph, canvas, …) throws
 * while rendering, only that pane shows a fallback — the ribbon, sidebars, tabs
 * and status bar keep working. Resets when the pane navigates to new content.
 */
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Changing this (leaf id + content signature) clears a prior error. */
  resetKey: string;
  label: string;
}

interface State {
  error: Error | null;
}

export class ViewErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[fable] view "${this.props.label}" crashed`, error, info.componentStack);
  }

  override componentDidUpdate(prev: Props): void {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="fable-view-error">
          <div className="fable-view-error-title">This view failed to render</div>
          <div className="fable-view-error-msg u-faint">
            {this.props.label}: {this.state.error.message}
          </div>
          <button onClick={() => this.setState({ error: null })}>Try again</button>
        </div>
      );
    }
    return this.props.children;
  }
}
