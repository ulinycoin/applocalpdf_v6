# Pre-send Privacy Audit — plan v2 (2026-11-27)

Status: approved direction, Stage 0 (contract) — this file.
Feature key: P.1 from the owner's research ("проверка на конфиденциальные данные" before sending a file out).

## 1. Product decision (owner, 2026-11-27)

Free, inside the existing 3 downloads/day quota:

- the audit itself (findings, groups, page numbers);
- the cleanup (whiteout of found PII + structure strip);
- green check statuses **on screen** — the user sees the proof in the UI, no download needed;
- downloading the cleaned PDF (one download from the daily allowance).

Pro:

- downloading the audit report / certificate (`localpdf-certificate.json` with input/output SHA-256 and
  every check result) as an official artifact for a client, compliance or a lawyer.

Rationale (owner's words, paraphrased): same mechanic as the OCR preview
(`analytics_snapshot.md:98-117`, 7.1% checkout among the users who saw it) — free users see the value,
the paid artifact is the thing they carry to a third party. Fits `CLAUDE.md:21`: processing is free,
the payer is the one who takes files out.

Not decided by code: money rules change only with the owner's explicit word. This file is that word.

## 2. Scope v1

| Detector | Kind | Action |
|---|---|---|
| Email | regex | whiteout |
| Phone (`+`, groups of 3+) | regex | whiteout |
| IBAN (`[A-Z]{2}\d{2}` + mod-97) | regex + checksum | whiteout |
| Card number (Luhn, 13–19 digits, prefixes 4/5/3/6) | regex + checksum | whiteout |
| Document id — only next to a keyword (`Passport`, `ID`, `Personal code`, `SSN`, `личный код`) | regex + anchor | whiteout; unreferenced number runs are not reported |
| Marked confidential (`CONFIDENTIAL`, `NDA`, `INTERNAL`, `строго конфиденциально`) | keyword | report only (user decides) |
| Author / software / dates in Info dict | structure | strip on export |
| XMP metadata (`/Metadata`) | structure | strip on export |
| Annotations (`/Annots`, incl. comments, highlights, popups) | structure | strip or flatten |
| Form fields (`/AcroForm`) | structure | flatten values into page, then remove |
| JavaScript (`/OpenAction`, `/Names /JavaScript`) | structure | strip |
| Embedded files (`/Names /EmbeddedFiles`, file attachments) | structure | strip |
| Optional content groups (layers) | structure | **not v1** — pdf-lib cannot flatten OCG |

Out of v1: images with PII (no OCR-rect mapping in v1), scanned pages without a text layer
(honest message: "no text layer, only metadata and structure were checked"), digital signatures,
addresses (too many false positives), ML anything.

## 3. Architecture — verified against code

### Audit (read-only, runs in the worker)

- Plugin `src/plugins/privacy-audit/` with `logic/index.ts`, run through `PROCESS_TOOL` with
  `options` — already allowed by `src/core/types/contracts.ts:276`
  (`payload: { toolId: string; inputIds: string[]; options?: Record<string, unknown> }`).
  No new worker command. The JSON report rides the same path as
  `src/plugins/pdf-info/ui/pdf-info-client.ts:8-42` (write report to vfs, read text, `JSON.parse`).
- Text spans: `extractPdfTextLayerSpans(...)` in `src/services/pdf/pdf-text-layer-extractor.ts:109`
  returns `PdfTextLayerSpan` with `xRatio / yRatio / widthRatio / heightRatio`
  (`:8-28`) — the same normalized top-down space the canvas elements use.
- Structure: existing `analyzePdfInfo` (`src/services/pdf/pdf-info-analyzer.ts:165`, `PdfInfoReport`)
  covers Info dict, XMP, fonts, encryption, linearization; v1 extends it with raw low-level reads
  for `/Annots`, `/AcroForm`, `/OpenAction`, `/Names` (JavaScript, EmbeddedFiles).

### Removal (text)

- Verified constraint: pdf-lib cannot cut text by byte offset; the only real removal is by rectangle —
  `processRectElement` in `src/services/pdf/studio-text-edit-applier.ts:1767` calls
  `collectOperatorsInRect({decodedByStream, pageWidth, pageHeight, rect})` and
  `redactOperatorsInDecodedStreams(streamState.decodedByStream, operators)`.
- Therefore every finding must carry a rect. Sanitize builds `rect` elements
  (`src/core/types/contracts.ts:207`) with a solid fill, no stroke, opacity 1 — exactly what
  `isCoverRect` (`src/services/pdf/text-edit/cover-rect.ts:8`) treats as a cover, and calls the same
  `APPLY_STUDIO_TEXT_EDITS` command (`contracts.ts:280`) that
  `src/v6/components/Studio/edit/use-studio-edit-controller.ts:643` already uses. Pages are re-baked
  there, so no separate sanitize engine is needed for text.
- Known limitation, documented in the UI: removal happens per show-text operator, so words that share
  one operator with the finding are removed too. v1 accepts it (over-redaction is safe); narrower
  splitting is a follow-up if real contracts show damage.

### Removal (structure, at export)

- Export lives in `src/app/react/studio-top-nav.tsx:242` (`exportDocument`). Two paths:
  1. `canExportAsSourceFile(doc.pages)` — returns the original bytes untouched. **Sanitize must force
     the rebuild path**, otherwise every stripped structure comes back.
  2. `PipelineRunner` → `src/v6/studio/pipeline/pipeline.worker.ts:29`
     (`PDFDocument.create()` + `copyPages`) — a fresh document, so catalog-level Info/XMP/JS is
     normally dropped, but page-level `/Annots` and `/AcroForm` survive and must be removed explicitly.
- v1 adds a strip step at that save: remove `/Annots`, flatten `/AcroForm` fields into the page then
  drop it, delete `/Metadata`, `/OpenAction`, `/Names /JavaScript`, `/Names /EmbeddedFiles`, and set
  the Info dict to `Producer: LocalPDF` only (no Title/Author/Creator/Subject/Keywords/dates).
- Honest wording: "no original author, software or timestamps; Producer says LocalPDF" — not
  "no metadata at all", because pdf-lib stamps Producer on save.

### Certificate and its known defect

- `buildCertificate` (`src/services/pdf/redact-verify/verify-service.ts:474`), `verifyRedactedPdf`
  (`src/services/pdf/redact-verify/index.ts:1`), format `localpdf-certificate/v1`, download today at
  `src/app/react/studio-top-nav.tsx:473` (`handleDownloadCertificate`).
- **Defect found 2026-11-27**: `checkMetadataXmp`
  (`src/services/pdf/redact-verify/verify-service.ts:294-318`) always returns
  `{ id: 'metadata_xmp', result: 'pass' }` — a rubber stamp. The other three checks are real
  (`text_extract` :176, `annotations` :324, `raw_bytes` :386). The privacy feature must replace it
  with a real check (parse Info, scan raw bytes for `<?xpacket`, `/Metadata`, `/OpenAction`,
  `/EmbeddedFiles`) before the certificate can claim metadata coverage.
- Pro gate for the certificate goes into `handleDownloadCertificate` and its comment
  (`studio-top-nav.tsx:460-478`, today: "deliberately not charged against the daily allowance").

### Corrections from the third review (verified in code and by probe)

1. **Form flatten order.** `pdf-lib` probe on 2026-11-27 (temp script, since deleted):
   a fresh `PDFDocument.create()` + `copyPages()` output has `getForm().getFields() === 0`, so
   `outputDoc.getForm().flatten()` is a no-op while the widget annotations stay on the page — deleting
   `/Annots` there loses the filled values instead of baking them. Flattening the **source** document
   first (`srcDoc.getForm().flatten()` in `try/catch`, one call per source) removes the fields and
   draws their appearances into page content; the widget annotations are still left behind by pdf-lib,
   so `/Annots` is stripped after `copyPages`. Acceptance test for Stage 2: a fixture with a filled
   text field, run through flatten + strip, must still yield its value through pdf.js text extraction.
   If `flatten()` throws (signature or locked fields), the report says the values could not be baked in;
   the page still exports without the annotations.
2. **Document id** is keyword-anchored only (see §2). A bare `\d{6}-\d{4}` would redact order and
   article numbers, which damages a normal invoice.
3. **Certificate gate scope.** Only the new privacy-audit certificate goes to Pro. The existing
   redaction certificate stays free: `website/src/data/features/redact-pdf.ts:89` promises "The checks
   and the certificate are part of the free workflow", and gating it would break a public promise plus
   the free-path e2e tests. Both artifacts must be distinguishable in code (`tool` field) and in copy.
4. **Live false claim found.** The redaction page said the export is re-checked for metadata
   (`website/src/data/features/redact-pdf.ts`, capabilities and proof text) while
   `checkMetadataXmp` is a stub. The copy now names only the checks that run (strings, annotations, raw
   bytes); metadata returns to the list in Stage 4 together with real stripping. Changelog entry added.

### Corrections from the fourth review

1. **Overlap precedence (fixed).** `withoutOverlaps` sorted by `start` before `PRIORITY`, so a phone
   match starting on a card's leading zeros (`00 4111 1111 1111 1111`) could evict the card. Order is
   now priority, then length, then start; the kept list is sorted back by start. Test added.
2. **Date prefix before a document number (fixed).** `2024-1127` after `Passport` was taken as the
   document number. `DATE_PREFIX = /^(?:19|20)\d{2}[-/.]\d{1,4}$/` is skipped; the next token wins.
3. **Short subscriber numbers (fixed).** `PHONE_CANDIDATE` demanded seven digits after the area code,
   so `+49 (30) 123456` was missed. Tail relaxed to `{5,13}`; the nine-digit floor in `looksLikePhone`
   still rejects order references.
4. **Stage 2 blocker — operator matching is start-only (confirmed in code, not yet fixed).**
   `operatorIntersectsRect` (`src/services/pdf/text-edit/stream-redaction.ts:46-49`) and
   `collectOperatorsForRedaction` (`:105`) test `opX >= left && opX <= right`, i.e. the operator's
   start point only. When a line is a single `Tj`/`TJ` starting left of the rect, both collectors
   return zero operators: the white rectangle is painted over text that stays in the stream and is
   still extractable. This affects today's whiteout as well, not only the new audit. Stage 2 starts
   with it: match the operator's horizontal extent (`[opX, opX + width]`, width estimated from the
   decoded segments and font size — half an em for Latin, one em for CJK) against `[left, right]`,
   accepting removal of the whole run as contracted, and prove it with a fixture whose line is one
   `Tj` through `text_extract`. If a leftover still survives, the sanitizer widens that finding to the
   line band and the report says the whole line was removed.

## 4. Stages

| Stage | Work | Days |
|---|---|---|
| 0 | This contract: detectors, actions, anchors, money, limits | 0.5 (done) |
| 1 | Detectors + span→rect mapping + IBAN mod-97 / Luhn + tests (done) | 1.5 |
| 2 | Sanitize apply (cover rects) + structure strip + forced rebuild at export; forms are flattened on the source document before `copyPages` | 1.5 |
| 3 | UI panel: grouped checkboxes, green statuses, "Clean & download", Pro-locked certificate row | 0.5 |
| 4 | Real metadata check in verify-service + audit report + certificate in Pro | 0.5 |
| 5 | Fixtures (synthetic PDFs with author/XMP/JS/annot/embedded) + unit + e2e | 1 |
| 6 | Site: `/features/privacy-check`, real `/features/flatten-pdf`, `shared/app-routes.ts:26-27` deep link, changelog, `llms.txt` | 0.5 |
| 7 | Telemetry, journal, release check | 0.5 |

Total 5.5–6.5 days.

## 5. Telemetry

- `STUDIO_PRIVACY_AUDIT_RUN` — pages, findings per kind, ms.
- `STUDIO_PRIVACY_SANITIZE` — removed count per kind, structure items, ms.
- `STUDIO_PRIVACY_CERT_DOWNLOAD` — plan, allowed/denied.
No file content, no matched values — only kinds and counts.

## 6. Non-goals

- No new worker command, no new engine for text removal, no ML model, no PDF→Word/Excel.
- No quota changes: the cleaned PDF is one download from the existing 3/day; the certificate in Pro
  is not charged against the allowance (it is proof, not the document).
