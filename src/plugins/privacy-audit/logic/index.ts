import type { ToolLogicFunction } from '../../../core/types/contracts';
import { auditPrivacy } from '../../../services/pdf/privacy-audit/audit';
import type { PrivacyFindingKind } from '../../../services/pdf/privacy-audit/detectors';
import { sanitizePrivacyBytes, widenToLineBand } from '../../../services/pdf/privacy-audit/sanitize';

function selectedKinds(raw: unknown): PrivacyFindingKind[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    return undefined;
  }
  return raw.filter((value): value is PrivacyFindingKind => typeof value === 'string') as PrivacyFindingKind[];
}

export const run: ToolLogicFunction = async ({ inputIds, options, fs, emitProgress }) => {
  if (inputIds.length === 0) {
    throw new Error('Privacy Check requires at least one input file');
  }

  emitProgress?.(5);
  const entry = await fs.read(inputIds[0]!);
  const blob = await entry.getBlob();
  emitProgress?.(15);

  const report = await auditPrivacy(blob, entry.getName());
  const kinds = selectedKinds(options?.kinds);
  const selected = kinds ? report.findings.filter((finding) => kinds.includes(finding.kind)) : report.findings;

  if (options?.sanitize !== true) {
    const outputEntry = await fs.write(new Blob([JSON.stringify(report)], { type: 'application/json' }));
    emitProgress?.(100);
    return { outputIds: [outputEntry.id] };
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const first = await sanitizePrivacyBytes(bytes, selected.flatMap((finding) => finding.rects));
  emitProgress?.(70);

  let cleaned = first.bytes;
  let residual = await auditPrivacy(new Blob([cleaned.slice().buffer as ArrayBuffer]), entry.getName());
  let widened = false;
  if (residual.findings.length > 0) {
    widened = true;
    const second = await sanitizePrivacyBytes(cleaned, widenToLineBand(residual.findings.flatMap((finding) => finding.rects)));
    cleaned = second.bytes;
    residual = await auditPrivacy(new Blob([cleaned.slice().buffer as ArrayBuffer]), entry.getName());
  }
  emitProgress?.(90);

  if (residual.findings.length > 0) {
    throw new Error(`The file still contains ${residual.findings.length} match(es) after cleaning`);
  }

  const sanitizedReport = {
    ...report,
    findings: selected,
    sanitized: {
      removedRects: first.removedRects,
      touchedPages: first.touchedPages,
      structure: first.structure,
      widenedLines: widened,
      residual: residual.findings.length,
    },
  };
  const pdfEntry = await fs.write(new Blob([cleaned.slice().buffer as ArrayBuffer], { type: 'application/pdf' }));
  const reportEntry = await fs.write(new Blob([JSON.stringify(sanitizedReport)], { type: 'application/json' }));
  emitProgress?.(100);

  return { outputIds: [pdfEntry.id, reportEntry.id] };
};
