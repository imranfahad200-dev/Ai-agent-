import React from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';

interface AgentErrorBoundaryProps {
  children: React.ReactNode;
  onRecovered?: () => void;
}

interface AgentErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isHealing: boolean;
  healedNote: string | null;
}

export class AgentErrorBoundary extends React.Component<
  AgentErrorBoundaryProps,
  AgentErrorBoundaryState
> {
  constructor(props: AgentErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isHealing: false,
      healedNote: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<AgentErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected rendering exception',
    };
  }

  async componentDidCatch(error: Error, info: React.ErrorInfo): Promise<void> {
    this.setState({ isHealing: true });
    try {
      const res = await fetch('/api/agent/debug/autofix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          errorMessage: error.message || 'Render crash',
          source: 'render',
          context: info.componentStack?.slice(0, 180),
          stack: error.stack,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          incident?: { fixAppliedEn?: string };
        };
        this.setState({
          isHealing: false,
          healedNote:
            data.incident?.fixAppliedEn ??
            'Recovered broken component state automatically.',
        });
        this.props.onRecovered?.();
        return;
      }
    } catch {
      // Keep fallback UI visible if backend is unreachable
    }
    this.setState({ isHealing: false });
  }

  handleRecover = () => {
    this.setState({
      hasError: false,
      errorMessage: '',
      isHealing: false,
      healedNote: null,
    });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-emerald-700">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <h1 className="font-display text-lg font-bold text-slate-950">
              Self-Healing Recovery Active
            </h1>
          </div>
          <p className="text-sm text-slate-600">
            CricAgent caught a UI exception and ran automatic state repair:
          </p>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 break-words">
            {this.state.errorMessage}
          </div>
          {this.state.healedNote && (
            <p className="text-xs font-medium text-emerald-800">
              {this.state.healedNote}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleRecover}
            disabled={this.state.isHealing}
            className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>
              {this.state.isHealing
                ? 'Auto-Fixing...'
                : 'Restore Workspace'}
            </span>
          </button>
        </div>
      </div>
    );
  }
}
