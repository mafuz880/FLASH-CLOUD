import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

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
    let readable = error.message || 'Something went wrong while loading Flash Cloud.';
    try {
      const parsed = JSON.parse(readable) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = parsed.error;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F7F4FF] ecube:bg-[#F3F3F7] p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-purple-100 ecube:border-[#DCDCE6] shadow-lg p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#1E1B4B] ecube:text-[#0C0C14] mb-2">
              Unable to complete request
            </h1>
            <p className="text-sm text-slate-600 ecube:text-[#4A4A58] mb-6 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#5423B8] text-white text-sm font-semibold hover:bg-[#43189C] ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Flash Cloud
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
