import type { ReactElement } from 'react';
import { useCallback } from 'react';
import { useStore } from 'zustand';
import type { AppProps } from './App';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { FatalScreen } from './screens/FatalScreen';

/** Top of the tree: a fatal error replaces everything, including a broken App. */
export function Root(props: AppProps): ReactElement {
  const { fatal } = props;
  const current = useStore(fatal, (s) => s.fatal);
  const onRenderError = useCallback(
    (error: unknown) => fatal.getState().report(error, 'render'),
    [fatal],
  );
  if (current) return <FatalScreen fatal={current} />;
  return (
    <ErrorBoundary onError={onRenderError}>
      <App {...props} />
    </ErrorBoundary>
  );
}
