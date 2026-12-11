import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  /** Changing this (e.g. the route) clears a caught error. */
  resetKey: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
  key: string;
}

/** A stale lazy chunk after a redeploy: only a reload fixes it. */
function isChunkError(err: Error): boolean {
  return /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError/i.test(err.message);
}

/**
 * Keeps one screen's crash inside that screen: the shell, the menu and the unlocked session
 * survive, so the owner never lands back on the lock screen because of a UI bug.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Slate screen error', error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = isChunkError(error);
    return (
      <div className="pk-card" role="alert" style={{ margin: 'var(--space-5)', padding: 'var(--space-5)' }}>
        <h2 className="pk-card__title">{stale ? 'SLATE WAS UPDATED' : 'THIS SCREEN HIT A PROBLEM'}</h2>
        <p style={{ margin: 'var(--space-3) 0' }}>
          {stale ? 'A new version is ready. Reload to use it.' : 'Your data is safe and still syncing. '}
          {!stale && <code style={{ color: 'var(--ink-2)' }}>{error.message}</code>}
        </p>
        <button
          type="button"
          className="pk-btn pk-btn--primary"
          onClick={() => (stale ? window.location.reload() : this.setState({ error: null }))}
        >
          {stale ? 'RELOAD' : 'TRY AGAIN'}
        </button>
      </div>
    );
  }
}
