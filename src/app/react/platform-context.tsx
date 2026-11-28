import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';
import type { PlatformBootstrap } from '../platform/bootstrap';

const PlatformContext = createContext<PlatformBootstrap | null>(null);

/**
 * Leaf provider: it only hands an already-built runtime down the tree.
 * Bootstrap lives in platform-bootstrap.tsx, so plugin UI can import this
 * module without pulling in the composition root (bootstrap -> create-platform
 * -> eager register-tools), which used to close an import cycle.
 */
export function PlatformProvider({ value, children }: { value: PlatformBootstrap; children: ReactNode }) {
  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform(): PlatformBootstrap {
  const value = useContext(PlatformContext);
  if (!value) {
    throw new Error('PlatformProvider is not mounted');
  }
  return value;
}
