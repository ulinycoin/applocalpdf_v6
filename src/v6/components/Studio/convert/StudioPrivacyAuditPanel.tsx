import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LinearIcon } from '../../icons/linear-icon';
import type { PlatformRuntime } from '../../../../app/platform/create-platform';
import type { PrivacyAuditReport } from '../../../../services/pdf/privacy-audit/audit';
import type { PrivacyFindingKind } from '../../../../services/pdf/privacy-audit/detectors';
import {
  requestPrivacyAudit,
  requestPrivacySanitize,
  type SanitizedPrivacyReport,
} from '../../../../plugins/privacy-audit/ui/privacy-audit-client';
import { resolveStudioInputFileId } from './studio-input-file';
import { useStudioStore } from '../studio-store';
import { downloadCertificateJson } from '../../../utils/redact-verify-ui';
import { downloadErrorCode, recordDownloadOutcome } from '../../../../app/platform/download-exit';
import { showStudioPaywall } from '../../../../app/react/studio-paywall';

interface StudioPrivacyAuditPanelProps {
  onClose?: () => void;
  inputFileId: string;
  fileName: string;
  runtime: PlatformRuntime;
  onCleanResult: (fileId: string, name: string) => Promise<void>;
  plan: 'basic' | 'pro';
}

const KIND_LABELS: Record<PrivacyFindingKind, string> = {
  email: 'Email addresses',
  phone: 'Phone numbers',
  iban: 'Bank accounts (IBAN)',
  card: 'Card numbers',
  'document-id': 'ID and passport numbers',
  'confidential-mark': 'Confidential markings',
};

const KIND_ORDER: PrivacyFindingKind[] = ['email', 'phone', 'iban', 'card', 'document-id', 'confidential-mark'];

function shortened(value: string): string {
  return value.length > 42 ? `${value.slice(0, 39)}…` : value;
}

function structureRows(report: PrivacyAuditReport): Array<{ label: string; value: string; warn: boolean }> {
  const { structure } = report;
  const rows: Array<{ label: string; value: string; warn: boolean }> = [];
  for (const [key, value] of Object.entries(structure.metadata)) {
    if (value) {
      rows.push({ label: key.charAt(0).toUpperCase() + key.slice(1), value, warn: true });
    }
  }
  if (structure.xmp) {
    rows.push({ label: 'XMP packet', value: 'Present', warn: true });
  }
  if (structure.javascript) {
    rows.push({ label: 'JavaScript', value: 'The file runs script when opened', warn: true });
  }
  if (structure.embeddedFiles.length > 0) {
    rows.push({ label: 'Embedded files', value: `${structure.embeddedFiles.length} attached`, warn: true });
  }
  if (structure.annotations > 0) {
    rows.push({ label: 'Annotations', value: `${structure.annotations} on pages`, warn: true });
  }
  if (structure.formFields > 0) {
    rows.push({ label: 'Form fields', value: `${structure.formFields} with values`, warn: true });
  }
  if (structure.outlines.length > 0) {
    const sample = structure.outlines.slice(0, 3).map(shortened).join(', ');
    rows.push({
      label: 'Bookmarks',
      value: `${structure.outlines.length} title(s): ${sample}${structure.outlines.length > 3 ? '…' : ''}`,
      warn: true,
    });
  }
  if (report.revisions > 1) {
    rows.push({
      label: 'Revisions',
      value: `${report.revisions} incremental saves — the earlier text can survive in older revisions`,
      warn: true,
    });
  }
  return rows;
}

export function StudioPrivacyAuditPanel({
  onClose,
  inputFileId,
  fileName,
  runtime,
  onCleanResult,
  plan,
}: StudioPrivacyAuditPanelProps) {
  const [report, setReport] = useState<PrivacyAuditReport | null>(null);
  const [result, setResult] = useState<SanitizedPrivacyReport | null>(null);
  const [selected, setSelected] = useState<Set<PrivacyFindingKind>>(new Set());
  const [isChecking, setIsChecking] = useState(true);
  const [isCleaning, setIsCleaning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  /**
   * A one-file document is audited as uploaded: flattening it through the pipeline would rebuild the
   * PDF from pages and silently drop the Info dictionary and XMP packet this check exists to find.
   */
  const resolveAuditTarget = useCallback(async (): Promise<string> => {
    const { activeDocumentId, documents } = useStudioStore.getState();
    const activeDoc = documents.find((doc) => doc.id === activeDocumentId);
    const sources = new Set((activeDoc?.pages ?? []).map((page) => page.fileId));
    if (sources.size === 1) {
      const [onlySource] = [...sources];
      if (onlySource) {
        return onlySource;
      }
    }
    return resolveStudioInputFileId(runtime, inputFileId, fileName);
  }, [fileName, inputFileId, runtime]);

  const presentKinds = useMemo(() => {
    if (!report) {
      return [] as PrivacyFindingKind[];
    }
    const kinds = new Set(report.findings.map((finding) => finding.kind));
    return KIND_ORDER.filter((kind) => kinds.has(kind));
  }, [report]);

  const runAudit = useCallback(async () => {
    abortRef.current?.abort();
    const requestId = ++requestIdRef.current;
    const abortController = new AbortController();
    abortRef.current = abortController;

    setIsChecking(true);
    setError(null);
    setReport(null);
    setResult(null);

    const runId = crypto.randomUUID();
    runtime.telemetry.track({ type: 'TOOL_RUN_STARTED', runId, toolId: 'privacy-audit', inputCount: 1 });

    try {
      const targetFileId = await resolveAuditTarget();
      const nextReport = await requestPrivacyAudit(runtime, targetFileId, abortController.signal);
      if (requestId !== requestIdRef.current) {
        return;
      }
      setReport(nextReport);
      setSelected(new Set(nextReport.findings.map((finding) => finding.kind)));
      runtime.telemetry.track({
        type: 'TOOL_RUN_RESULT',
        runId,
        toolId: 'privacy-audit',
        durationMs: 0,
        outputCount: 0,
      });
    } catch (err) {
      if (requestId !== requestIdRef.current || abortController.signal.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : 'Privacy check failed';
      setError(message);
      runtime.telemetry.track({
        type: 'TOOL_RUN_ERROR',
        runId,
        toolId: 'privacy-audit',
        durationMs: 0,
        code: 'PRIVACY_AUDIT_FAILED',
        message,
      });
    } finally {
      if (requestId === requestIdRef.current) {
        setIsChecking(false);
      }
    }
  }, [resolveAuditTarget, runtime]);

  useEffect(() => {
    void runAudit();
  }, [runAudit]);

  const toggleKind = (kind: PrivacyFindingKind) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(kind)) {
        next.delete(kind);
      } else {
        next.add(kind);
      }
      return next;
    });
  };

  const cleanFile = useCallback(async () => {
    if (!report || isCleaning) {
      return;
    }
    setIsCleaning(true);
    setError(null);
    const runId = crypto.randomUUID();
    runtime.telemetry.track({ type: 'TOOL_RUN_STARTED', runId, toolId: 'privacy-audit', inputCount: 1 });

    try {
      const targetFileId = await resolveAuditTarget();
      const kinds = presentKinds.filter((kind) => selected.has(kind));
      const sanitized = await requestPrivacySanitize(runtime, targetFileId, kinds);
      await onCleanResult(sanitized.pdfFileId, fileName);
      setResult(sanitized.report);
      runtime.telemetry.track({
        type: 'TOOL_RUN_RESULT',
        runId,
        toolId: 'privacy-audit',
        durationMs: 0,
        outputCount: 1,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cleaning failed';
      setError(message);
      runtime.telemetry.track({
        type: 'TOOL_RUN_ERROR',
        runId,
        toolId: 'privacy-audit',
        durationMs: 0,
        code: 'PRIVACY_SANITIZE_FAILED',
        message,
      });
    } finally {
      setIsCleaning(false);
    }
  }, [isCleaning, onCleanResult, presentKinds, report, resolveAuditTarget, runtime, selected]);

  const rows = report ? structureRows(report) : [];
  const findingCount = report?.findings.length ?? 0;
  const coveredCount = report?.coveredText.length ?? 0;
  const attentionCount = findingCount + coveredCount;
  const selectedCount = report
    ? report.findings.filter((finding) => selected.has(finding.kind)).length
    : 0;
  const busy = isChecking || isCleaning;

  return (
    <div className="cvt-shell">
      <nav className="cvt-nav">
        <a className="studio-logo" href="#" onClick={(event) => { event.preventDefault(); onClose?.(); }}>
          <div className="studio-nav-logo-icon">L</div>
          <span className="studio-logo-title">LocalPDF</span>
        </a>
        <span className="studio-nav-sep">/</span>
        <span className="cvt-nav-tool">Privacy Check</span>
        <div style={{ flex: 1 }} />
        <button type="button" className="cvt-nav-btn" onClick={onClose} disabled={busy}>
          <LinearIcon name="chevron-left" size={12} />
          All tools
        </button>
        <button type="button" className="cvt-nav-btn" onClick={onClose} disabled={busy}>
          Studio
        </button>
      </nav>

      <div className="cvt-page-wrap custom-scrollbar">
        <div className="cvt-page">
          <div className="cvt-tool-header">
            <div className="cvt-tool-icon">
              <LinearIcon name="lock" size={20} />
            </div>
            <div>
              <div className="cvt-tool-title">Privacy Check</div>
              <div className="cvt-tool-desc">
                Find contact details, payment numbers and hidden metadata before you send a file on.
              </div>
              <div className="cvt-privacy-badge">
                <LinearIcon name="lock" size={10} />
                Processed locally · files never leave your device
              </div>
            </div>
          </div>

          <div className="cvt-stage">
            <div className="cvt-file-item">
              <div className="cvt-file-icon">
                <LinearIcon name="word" size={16} />
              </div>
              <div>
                <div className="cvt-file-name">{fileName}</div>
              </div>
            </div>

            {isChecking && (
              <div className="pdf-info-loading" style={{ justifyContent: 'center', padding: '32px 0' }}>
                <div style={{ width: 32, height: 32, border: '3px solid var(--border)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'cvt-spin 0.8s linear infinite' }} />
                <span>Checking the file locally…</span>
              </div>
            )}

            {error && (
              <div className="pdf-info-alert pdf-info-alert--error">
                <strong>{result ? 'Cleaning stopped' : 'Check failed'}</strong>
                <p>{error}</p>
                <button className="cvt-btn-ghost" type="button" onClick={() => void runAudit()} style={{ marginTop: 12 }} disabled={busy}>
                  Check again
                </button>
              </div>
            )}

            {!isChecking && report && !result && (
              <>
                <div className={`privacy-check-summary${attentionCount === 0 ? ' is-clear' : ''}`}>
                  <LinearIcon name={attentionCount === 0 ? 'check' : 'lock'} size={16} />
                  <div>
                    <strong>
                      {attentionCount === 0
                        ? 'Nothing personal found in the text'
                        : findingCount === 0
                          ? `${coveredCount} line${coveredCount === 1 ? '' : 's'} of text still copy from under a cover`
                          : `${findingCount} thing${findingCount === 1 ? '' : 's'} worth a look`}
                    </strong>
                    <p>
                      {report.pageCount} page{report.pageCount === 1 ? '' : 's'} checked
                      {report.scannedPages.length > 0
                        ? ` · ${report.scannedPages.length} scanned page${report.scannedPages.length === 1 ? ' has' : 's have'} no text layer, so they were not searched`
                        : ''}
                      .
                    </p>
                  </div>
                </div>

                {presentKinds.length > 0 && (
                  <div className="privacy-check-group">
                    <div className="privacy-check-group-title">What to remove</div>
                    {presentKinds.map((kind) => {
                      const matches = report.findings.filter((finding) => finding.kind === kind);
                      return (
                        <label key={kind} className="privacy-check-row">
                          <input
                            type="checkbox"
                            checked={selected.has(kind)}
                            onChange={() => { toggleKind(kind); }}
                          />
                          <span className="privacy-check-row-main">
                            <span className="privacy-check-row-label">{KIND_LABELS[kind]}</span>
                            <span className="privacy-check-row-values">
                              {matches.slice(0, 3).map((finding) => shortened(finding.value)).join(' · ')}
                              {matches.length > 3 ? ` · +${matches.length - 3}` : ''}
                            </span>
                          </span>
                          <span className="privacy-check-row-count">{matches.length}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {coveredCount > 0 && (
                  <div className="privacy-check-group">
                    <div className="privacy-check-group-title">Text under a fill or image</div>
                    {report.coveredText.slice(0, 6).map((item, index) => (
                      <div key={`${item.page}-${index}`} className="privacy-check-row">
                        <span className="privacy-check-row-main">
                          <span className="privacy-check-row-label">
                            Page {item.page} · {item.kind === 'image' ? 'image' : 'shape'} on top
                          </span>
                          <span className="privacy-check-row-values">{shortened(item.text)}</span>
                        </span>
                        <span className="privacy-check-row-count">copies</span>
                      </div>
                    ))}
                    {coveredCount > 6 && (
                      <div className="privacy-check-row privacy-check-row--empty">
                        +{coveredCount - 6} more on other pages
                      </div>
                    )}
                  </div>
                )}

                <div className="privacy-check-group">
                  <div className="privacy-check-group-title">Hidden in the file</div>
                  {rows.length === 0 ? (
                    <div className="privacy-check-row privacy-check-row--empty">
                      No author, XMP packet, script, attachment, annotation or form value.
                    </div>
                  ) : (
                    rows.map((row) => (
                      <div key={row.label} className="privacy-check-row">
                        <span className="privacy-check-row-main">
                          <span className="privacy-check-row-label">{row.label}</span>
                          <span className="privacy-check-row-values">{row.value}</span>
                        </span>
                        <span className="privacy-check-row-count">stripped</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="privacy-check-actions">
                  <button
                    type="button"
                    className="cvt-btn-primary"
                    onClick={() => void cleanFile()}
                    disabled={isCleaning || (selectedCount === 0 && rows.length === 0 && coveredCount === 0)}
                  >
                    {isCleaning ? 'Cleaning…' : 'Clean this file'}
                  </button>
                  <span className="privacy-check-hint">
                    {selectedCount === 0 && rows.length === 0 && coveredCount === 0
                      ? 'Nothing to remove.'
                      : 'A cleaned copy is added to the canvas as a new document; the original stays untouched.'}
                  </span>
                </div>
              </>
            )}

            {result && (
              <div className="privacy-check-summary is-clear">
                <LinearIcon name="check" size={16} />
                <div>
                  <strong>Cleaned and checked again</strong>
                  <p>
                    {result.sanitized.removedRects} removal{result.sanitized.removedRects === 1 ? '' : 's'} on{' '}
                    {result.sanitized.touchedPages.length} page{result.sanitized.touchedPages.length === 1 ? '' : 's'}
                    {result.sanitized.widenedLines ? ', one line widened to cover a whole text run' : ''}. The second
                    check found nothing left.
                  </p>
                  <p>The cleaned copy is on the canvas — export it from there as usual.</p>
                  <div className="privacy-check-actions" style={{ marginTop: 12 }}>
                    <button type="button" className="cvt-btn-primary" onClick={onClose}>
                      Back to canvas
                    </button>
                    {result.certificateJson && (
                      <button
                        type="button"
                        className="cvt-btn-ghost"
                        onClick={() => {
                          const certificateJson = result.certificateJson;
                          if (!certificateJson) {
                            return;
                          }
                          if (plan !== 'pro') {
                            showStudioPaywall(
                              runtime.telemetry,
                              'Verification certificates are a Pro feature',
                              undefined,
                              { toolId: 'studio.privacy.sanitize', trigger: 'certificate_download' },
                            );
                            return;
                          }
                          const exitContext = {
                            telemetry: runtime.telemetry,
                            plan: runtime.billing.getContext().plan,
                            surface: 'studio' as const,
                            exit: 'convert_panel' as const,
                            toolId: 'studio.privacy.sanitize',
                          };
                          try {
                            downloadCertificateJson(certificateJson, fileName);
                            recordDownloadOutcome(exitContext, 'success', 1, 1);
                          } catch (error) {
                            recordDownloadOutcome(exitContext, 'failure', 1, 0, downloadErrorCode(error));
                          }
                        }}
                      >
                        {plan === 'pro' ? 'Download certificate' : 'Download certificate (Pro)'}
                      </button>
                    )}
                  </div>
                  {result.certificateJson && (
                    <span className="privacy-check-hint">
                      SHA-256 hashes and check results as JSON proof of cleaning.
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
