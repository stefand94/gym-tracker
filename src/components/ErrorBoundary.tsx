import { Component, type ReactNode } from 'react';
import { backupTime, clearDayPlans, restoreBackup, rescueCopy } from '../state/persist';
import { downloadJson } from '../lib/download';

interface Props {
  children: ReactNode;
  /** When this changes (another screen), the error is cleared and the children get another go. */
  resetKey?: string;
}

/**
 * What shows instead of a blank page when a screen crashes. Round each screen (the tabs keep working) and round the
 * whole app. The saved data is left alone; going back to the last working copy is his choice.
 */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const backup = backupTime();
    const reload = () => {
      if (['/', '/target', undefined].includes(this.props.resetKey)) clearDayPlans();
      window.location.reload();
    };
    const goBack = () => {
      const when = new Date(backup!).toLocaleString();
      if (!window.confirm(`Go back to the copy from ${when}? Anything newer that hasn't synced is left out.`)) return;
      if (restoreBackup()) window.location.reload();
    };
    return (
      <div className="crash" role="alert">
        <h1 className="page-title">This screen broke</h1>
        <p>Your workouts are still saved on this phone. Reloading usually fixes it.</p>
        <p className="small dim crash-detail">{error.message}</p>
        <button className="btn btn-primary btn-block" onClick={reload}>
          Reload
        </button>
        <button className="btn btn-block" onClick={() => downloadJson('gym-tracker-rescue', rescueCopy())}>
          Save a copy of my data
        </button>
        {backup && (
          <button className="btn btn-ghost btn-block" onClick={goBack}>
            Go back to the last working copy
          </button>
        )}
      </div>
    );
  }
}
