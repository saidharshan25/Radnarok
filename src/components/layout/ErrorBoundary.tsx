import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RAGNAROK ErrorBoundary:', error, info);
  }

  handleRetry = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  handleHome = () => {
    this.setState({ hasError: false });
    window.location.assign('/');
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] px-4 text-center text-white">
          <div className="max-w-md rounded-2xl border border-white/10 bg-[#111111] p-8 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#FFD34D]/30 bg-[#FFD34D]/10">
              <AlertTriangle className="h-6 w-6 text-[#FFD34D]" />
            </div>
            <div className="mt-4 inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[10px] font-semibold tracking-[0.14em] text-zinc-300 uppercase">
              500 · Something went wrong
            </div>
            <h1 className="font-heading mt-3 text-2xl font-semibold tracking-tight text-white">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              An unexpected error interrupted this page. Try reloading, or head back to the home
              arena.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#FFBA00] px-5 text-xs font-semibold tracking-[0.06em] text-[#0A0A0A] uppercase transition-colors hover:bg-[#E0A300]"
              >
                <RefreshCw className="h-4 w-4" />
                Retry
              </button>
              <button
                type="button"
                onClick={this.handleHome}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/15 bg-white/[0.03] px-5 text-xs font-semibold tracking-[0.06em] text-white uppercase transition-colors hover:border-white/25 hover:bg-white/[0.07]"
              >
                <Home className="h-4 w-4" />
                Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
