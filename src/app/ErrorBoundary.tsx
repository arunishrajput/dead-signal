import type { ErrorInfo, ReactNode } from 'react';
import { Component } from 'react';

type ErrorBoundaryProps = {
  readonly onError: (error: unknown, componentStack: string | null | undefined) => void;
  readonly children: ReactNode;
};

type ErrorBoundaryState = { readonly failed: boolean };

/**
 * Catches render errors below it (including R3F's, which it forwards out of the Canvas) and hands
 * them to the fatal store. React only supports error boundaries as class components.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    this.props.onError(error, info.componentStack);
  }

  override render(): ReactNode {
    // The fatal screen takes over at the App level; render nothing broken meanwhile.
    return this.state.failed ? null : this.props.children;
  }
}
