import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FBF9F6] text-[#1B1918] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E6E0D8] rounded-xl p-8">
            <p className="text-xs uppercase tracking-widest text-[#9E1B32] font-semibold mb-2">
              Service Notice
            </p>
            <h1 className="font-serif text-2xl font-semibold mb-3">
              Something interrupted your session
            </h1>
            <p className="text-sm text-[#5C5652] leading-relaxed mb-6">
              We logged the issue safely. Please reload the page or sign in again to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#9E1B32] text-white text-sm font-medium rounded-lg hover:bg-[#821528] transition-colors"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
