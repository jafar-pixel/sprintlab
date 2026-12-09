import { Component, type ReactNode } from 'react';

/** If a screen crashes, show what happened and a way back instead of a black page. */
export class Guard extends Component<{ children: ReactNode; onBack?: () => void }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error) { console.error('[PROVEN] screen crashed:', err); }
  render() {
    const { err } = this.state;
    if (!err) return this.props.children;
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl border border-orange-500/40 bg-slate-900/80 p-6 text-slate-200">
          <div className="text-lg font-semibold text-orange-400 mb-2">This screen hit an error</div>
          <div className="text-sm text-slate-400 mb-4 break-words">{err.message}</div>
          <div className="flex gap-3">
            {this.props.onBack && <button className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600" onClick={() => { this.setState({ err: null }); this.props.onBack?.(); }}>‹ Back</button>}
            <button className="px-4 py-2 rounded-lg bg-orange-500 text-black font-semibold" onClick={() => location.reload()}>Reload</button>
          </div>
        </div>
      </div>
    );
  }
}
