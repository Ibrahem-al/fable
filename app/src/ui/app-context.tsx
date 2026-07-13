/**
 * React app context — INTEGRATOR-OWNED shared UI primitive (scaffold: DONE).
 */
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { App } from '@/core/types';

const AppContext = createContext<App | null>(null);

export function AppProvider({ app, children }: { app: App; children: ReactNode }) {
  return <AppContext.Provider value={app}>{children}</AppContext.Provider>;
}

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error('[fable] useApp() outside <AppProvider>');
  return app;
}
