import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected error occurred.',
    };
  }

  override render() {
    if (this.state.hasError) {
      const friendly = this.state.message;
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0B0F0E] text-white p-6">
          <div className="max-w-md w-full rounded-2xl border border-white/10 bg-[#121816] p-6 space-y-4 text-center">
            <h2 className="text-lg font-bold">SPIDY STREAM Recovery</h2>
            <p className="text-xs text-neutral-300 break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="min-h-[44px] px-5 rounded-xl bg-[#16A34A] text-white text-sm font-semibold"
            >
              Continue
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
