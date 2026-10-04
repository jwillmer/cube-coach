// Keeps one broken panel from taking the whole page (and the cube) down.
import { Component, type ReactNode } from 'react';
import i18n from '../i18n';

export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex flex-col gap-2 rounded-2xl border border-[var(--danger)] p-4">
        <p className="font-semibold text-[var(--danger)]">{i18n.t('panelError.title', { ns: 'shell' })}</p>
        <p className="text-[14px] text-[var(--muted)]">{i18n.t('panelError.body', { ns: 'shell' })}</p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="min-h-11 self-start rounded-xl bg-[var(--surface-2)] px-4 font-semibold"
        >
          {i18n.t('panelError.retry', { ns: 'shell' })}
        </button>
      </div>
    );
  }
}
