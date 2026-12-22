import type { ToolLogicFunction } from '../../../core/types/contracts';
import { auditPrivacy } from '../../../services/pdf/privacy-audit/audit';
import type { PrivacyFindingKind } from '../../../services/pdf/privacy-audit/detectors';
import { sanitizePrivacyBytes, widenToLineBand } from '../../../services/pdf/privacy-audit/sanitize';
import { buildCertificate, findRedactedStringsInRawBytes, sha256Hex, sha256String } from '../../../services/pdf/redact-verify';
import type { RedactCheck } from '../../../services/pdf/redact-verify/redact-verify-types';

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
  // Text a fill or image covers is invisible but still extracts, so it goes even when the user only
  // asked to strip personal data: leaving it behind is exactly the leak the checker reports.
  const coveredRects = report.coveredText.map((finding) => finding.rect);
  const first = await sanitizePrivacyBytes(bytes, [...selected.flatMap((finding) => finding.rects), ...coveredRects]);
  emitProgress?.(70);

  let cleaned = first.bytes;
  let residual = await auditPrivacy(new Blob([cleaned.slice().buffer as ArrayBuffer]), entry.getName());
  let widened = false;
  if (residual.findings.length > 0 || residual.coveredText.length > 0) {
    widened = residual.findings.length > 0;
    const second = await sanitizePrivacyBytes(cleaned, [
      ...widenToLineBand(residual.findings.flatMap((finding) => finding.rects)),
      ...residual.coveredText.map((finding) => finding.rect),
    ]);
    cleaned = second.bytes;
    residual = await auditPrivacy(new Blob([cleaned.slice().buffer as ArrayBuffer]), entry.getName());
  }
  emitProgress?.(90);

  const residualText = residual.findings.length + residual.coveredText.length;
  const residualOutlines = residual.structure.outlines.length;
  if (residualText > 0 || residualOutlines > 0) {
    throw new Error(
      `The file still contains ${residualText} match(es) and ${residualOutlines} bookmark title(s) after cleaning`,
    );
  }

  // The certificate repeats what the second pass actually measured — no check is hardcoded to pass.
  const removedValues = selected.map((finding) => finding.value).filter((value) => value.length >= 3);
  const rawLeaks = findRedactedStringsInRawBytes(cleaned, removedValues);
  const structure = residual.structure;
  const metadataLeaks = Object.keys(structure.metadata).length > 0
    || structure.xmp
    || structure.javascript
    || structure.embeddedFiles.length > 0
    || structure.outlines.length > 0;
  const annotationLeaks = structure.annotations > 0 || structure.formFields > 0;
  const checks: RedactCheck[] = [
    {
      id: 'text_extract',
      result: residualText === 0 ? 'pass' : 'fail',
      message: residualText === 0 ? undefined : `${residualText} match(es) still readable`,
    },
    { id: 'metadata_xmp', result: metadataLeaks ? 'fail' : 'pass' },
    { id: 'annotations', result: annotationLeaks ? 'fail' : 'pass' },
    {
      id: 'raw_bytes',
      result: removedValues.length === 0 ? 'skip' : rawLeaks.length > 0 ? 'fail' : 'pass',
      message: rawLeaks.length > 0 ? `${rawLeaks.length} removed value(s) still in the raw bytes` : undefined,
    },
  ];
  const certificate = checks.every((check) => check.result === 'pass')
    ? buildCertificate({
      inputSha256: await sha256Hex(bytes),
      outputSha256: await sha256Hex(cleaned),
      redactedStringHashes: await Promise.all(
        removedValues.map(async (value) => `sha256:${await sha256String(value)}`),
      ),
      checks,
      stats: { pages: report.pageCount, redactionCount: first.removedRects },
      appVersion: 'privacy-audit',
      tool: 'studio.privacy.sanitize',
    })
    : undefined;

  const sanitizedReport = {
    ...report,
    findings: selected,
    sanitized: {
      removedRects: first.removedRects,
      touchedPages: first.touchedPages,
      structure: first.structure,
      widenedLines: widened,
      residual: residualText,
      coveredRuns: coveredRects.length,
    },
    certificateJson: certificate ? JSON.stringify(certificate) : undefined,
  };
  const pdfEntry = await fs.write(new Blob([cleaned.slice().buffer as ArrayBuffer], { type: 'application/pdf' }));
  const reportEntry = await fs.write(new Blob([JSON.stringify(sanitizedReport)], { type: 'application/json' }));
  emitProgress?.(100);

  return { outputIds: [pdfEntry.id, reportEntry.id] };
};
