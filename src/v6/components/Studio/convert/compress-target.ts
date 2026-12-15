/** Parses the target-size field of the Compress panel into bytes. */
export function targetBytesFromMb(value: string): number | undefined {
  // A comma decimal is what a European keyboard produces; silently ignoring it would look like "no target".
  const normalized = value.trim().replace(',', '.');
  if (!normalized) {
    return undefined;
  }
  const megabytes = Number.parseFloat(normalized);
  return Number.isFinite(megabytes) && megabytes > 0 ? Math.round(megabytes * 1024 * 1024) : undefined;
}

/** One-click targets offered in the Compress panel; 1 MB is 1024 KB, matching the MB field. */
export const COMPRESS_TARGET_PRESETS = [
  { kb: 200, label: '200 KB' },
  { kb: 500, label: '500 KB' },
  { kb: 1024, label: '1 MB' },
] as const;

export interface CompressTargetSettings {
  targetMb: string;
  targetPresetKb: number | null;
}

/** A selected preset wins; the MB field is the custom fallback. */
export function targetBytesFromSettings(settings: CompressTargetSettings): number | undefined {
  if (settings.targetPresetKb && settings.targetPresetKb > 0) {
    return Math.round(settings.targetPresetKb * 1024);
  }
  return targetBytesFromMb(settings.targetMb);
}

/** Reads the `target` query parameter (kilobytes) of the exact-size landing page deep links. */
export function parseCompressTargetKb(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const kb = Number.parseInt(value, 10);
  return Number.isFinite(kb) && kb >= 50 && kb <= 10240 ? kb : null;
}
