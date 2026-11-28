import type { ReactNode } from 'react';
import { useEffect, useMemo } from 'react';
import { bootstrapPlatform, type PlatformBootstrap } from '../platform/bootstrap';
import { buildSessionAttributedEvent } from '../platform/browser-context';
import { PlatformProvider } from './platform-context';
import { installPlatformTestApi } from './platform-test-api';

function usePlatformRuntimeInit(value: PlatformBootstrap) {
  useEffect(() => {
    value.runtime.billing.initialize().catch(console.error);
    value.runtime.telemetry.track(buildSessionAttributedEvent());
    return installPlatformTestApi(value.runtime);
  }, [value]);
}

/**
 * Composition root for the SPA: builds the runtime once and mounts the leaf
 * provider. Kept apart from platform-context.tsx so plugin UI modules never
 * import bootstrapPlatform (that import used to close a 20-module cycle).
 */
export function BootstrapPlatformProvider({ children }: { children: ReactNode }) {
  const value = useMemo(() => bootstrapPlatform('browser-worker'), []);
  usePlatformRuntimeInit(value);

  return <PlatformProvider value={value}>{children}</PlatformProvider>;
}
