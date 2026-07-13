/**
 * Lazy graph view wrappers — OWNER: W5b graph.
 *
 * registerGraphModule runs at boot, but the graph carries the heaviest feature
 * payload (d3-force + the canvas renderer). ARCHITECTURE Risk #9 mandates the
 * graph as a lazy chunk, so the real views load on first open via dynamic import
 * behind a Suspense boundary; d3-force stays out of the initial bundle.
 */
import { lazy, Suspense } from 'react';
import type { ReactElement } from 'react';
import type { ViewProps } from '@/core/types';

const GlobalGraphView = lazy(() => import('./graph-view').then((m) => ({ default: m.GlobalGraphView })));
const LocalGraphView = lazy(() => import('./graph-view').then((m) => ({ default: m.LocalGraphView })));

function Loading(): ReactElement {
  return (
    <div className="fable-view-placeholder">
      <span className="u-muted">Loading graph…</span>
    </div>
  );
}

export function GlobalGraphViewLazy(props: ViewProps): ReactElement {
  return (
    <Suspense fallback={<Loading />}>
      <GlobalGraphView {...props} />
    </Suspense>
  );
}

export function LocalGraphViewLazy(props: ViewProps): ReactElement {
  return (
    <Suspense fallback={<Loading />}>
      <LocalGraphView {...props} />
    </Suspense>
  );
}
