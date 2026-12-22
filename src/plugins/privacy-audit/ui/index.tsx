import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlatform } from '../../../app/react/platform-context';
import type { PrivacyAuditReport } from '../../../services/pdf/privacy-audit/audit';
import { requestPrivacyAudit } from './privacy-audit-client';

interface PrivacyCheckConfigProps {
  inputFiles: string[];
  onStart: (options?: Record<string, unknown>) => void;
  onBack: () => void;
  onPickFiles?: (files: File[]) => void | Promise<void>;
  onClearFiles?: () => void | Promise<void>;
}

type Phase = 'idle' | 'checking' | 'report' | 'error';

const KIND_LABELS: Record<string, string> = {
  email: 'Email',
  phone: 'Phone',
  iban: 'IBAN',
  card: 'Card number',
  'document-id': 'Document id',
  'confidential-mark': 'Marking',
};

export default function PrivacyCheckConfig({ inputFiles, onBack }: PrivacyCheckConfigProps) {
  const { runtime } = usePlatform();
  const [phase, setPhase] = useState<Phase>('idle');
  const [fileName, setFileName] = useState('');
  const [report, setReport] = useState<PrivacyAuditReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const runCheck = useCallback(async () => {
    if (inputFiles.length === 0) {
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('checking');
    setError(null);
    try {
      const entry = await runtime.vfs.read(inputFiles[0]!);
      setFileName(entry.getName());
      const result = await requestPrivacyAudit(runtime, inputFiles[0]!, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      setReport(result);
      setPhase('report');
    } catch (cause) {
      if (controller.signal.aborted) {
        return;
      }
      setError(cause instanceof Error ? cause.message : 'Privacy check failed');
      setPhase('error');
    }
  }, [inputFiles, runtime]);

  const structureFacts = report
    ? [
        report.structure.encrypted ? 'Encrypted — the file could not be read' : null,
        Object.keys(report.structure.metadata).length > 0
          ? `Metadata: ${Object.keys(report.structure.metadata).join(', ')}`
          : 'No author or producer metadata',
        report.structure.xmp ? 'XMP block present' : null,
        report.structure.javascript ? 'JavaScript in the file' : null,
        report.structure.embeddedFiles.length > 0
          ? `Embedded files: ${report.structure.embeddedFiles.join(', ')}`
          : null,
        report.structure.annotations > 0 ? `${report.structure.annotations} annotations` : null,
        report.structure.formFields > 0 ? `${report.structure.formFields} form fields` : null,
        report.structure.outlines.length > 0
          ? `Bookmarks: ${report.structure.outlines.length} (${report.structure.outlines.slice(0, 3).join(', ')}${report.structure.outlines.length > 3 ? '…' : ''})`
          : null,
        report.scannedPages.length > 0
          ? `Pages without a text layer (not checked): ${report.scannedPages.join(', ')}`
          : null,
      ].filter((fact): fact is string => Boolean(fact))
    : [];

  return (
    <div className="privacy-check-panel">
      <div className="privacy-check-head">
        <div>
          <h3>Privacy Check</h3>
          <p className="privacy-check-sub">
            Find contact details, payment numbers and hidden structure before the file leaves your machine.
          </p>
        </div>
        <div className="privacy-check-actions">
          <button type="button" className="button-secondary" onClick={onBack}>
            Back
          </button>
          <button type="button" className="button-primary" onClick={() => void runCheck()} disabled={inputFiles.length === 0 || phase === 'checking'}>
            {phase === 'checking' ? 'Checking…' : 'Check this file'}
          </button>
        </div>
      </div>

      {inputFiles.length === 0 ? (
        <p className="privacy-check-note">Add a PDF to the workspace first.</p>
      ) : (
        <p className="privacy-check-note">File: {fileName || 'selected PDF'}</p>
      )}

      {phase === 'error' ? <p className="privacy-check-error">{error}</p> : null}

      {report ? (
        <>
          <div className="privacy-check-section">
            <h4>What was found</h4>
            {report.findings.length === 0 ? (
              <p className="privacy-check-note">No contact details, payment numbers or marked ids in the text layer.</p>
            ) : (
              <ul className="privacy-check-findings">
                {report.findings.map((finding) => (
                  <li key={`${finding.kind}-${finding.page}-${finding.value}`}>
                    <span className={`privacy-check-kind is-${finding.kind}`}>{KIND_LABELS[finding.kind] ?? finding.kind}</span>
                    <span className="privacy-check-value">{finding.value}</span>
                    <span className="privacy-check-page">page {finding.page}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="privacy-check-section">
            <h4>Hidden structure</h4>
            {structureFacts.length === 0 ? (
              <p className="privacy-check-note">No author metadata, scripts, attachments, annotations or bookmarks.</p>
            ) : (
              <ul className="privacy-check-facts">
                {structureFacts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
