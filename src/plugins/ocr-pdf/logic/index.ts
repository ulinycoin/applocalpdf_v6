import type { IFileSystem, ToolLogicFunction, ToolProgressDetail } from '../../../core/types/contracts';
import { createOcrEngine, OCR_PSM, type OcrWord } from '../../../services/ocr/ocr-engine';
import { OcrPipelineError } from '../../../services/ocr/ocr-errors';
import { buildFontSupportProfile } from '../../../services/ocr/font-profile';
import {
  detectDocumentLanguage,
  isClearlyBetterScriptReading,
  pickScriptProbeWinner,
  scriptProbesForProbe,
  selectAutoOcrLanguagePack,
  type ScriptProbeLanguage,
  type SupportedOcrLanguage,
} from '../../../services/ocr/language-detector';
import { detectTablesFromWords, renderDetectedTablesAsMarkdown, type DetectedTable } from '../../../services/ocr/table-detector';
import { buildSearchablePdfFromImages } from '../../../services/ocr/searchable-pdf';
import { preprocessImageForOcr, type OcrPreprocessProfile } from '../../../services/ocr/image-preprocess';
import { createPdfRasterizer } from '../../../services/pdf/pdf-rasterizer';
import { extractEmbeddedPdfText } from '../../../services/pdf/pdf-text-extractor';

type OcrLanguageMode = 'auto' | 'manual';
type OcrOutputFormat = 'txt' | 'json' | 'searchable-pdf';
type OcrMode = 'accurate' | 'fast';

interface OcrRunOptions {
  languageMode: OcrLanguageMode;
  language: string;
  outputFormat: OcrOutputFormat;
  mode: OcrMode;
  preserveFormatting: boolean;
  detectTables: boolean;
  /** Page segmentation override; engine default is OCR_PSM.SINGLE_BLOCK. */
  psm?: number;
}

interface PageAnalysis {
  text: string;
  words: OcrWord[];
  tables: DetectedTable[];
}

interface OcrChunkResult {
  text: string;
  confidence: number | null;
  usedLanguage: string;
  languageFallbackUsed: boolean;
  words: OcrWord[];
  pdfBytes?: Uint8Array;
}

const SUPPORTED_LANGUAGES: SupportedOcrLanguage[] = ['eng', 'rus', 'ukr', 'deu', 'fra', 'spa', 'ita', 'por', 'jpn', 'chi_sim', 'hin', 'ara'];
const DEFAULT_LANGUAGE: SupportedOcrLanguage = 'eng';
const AUTO_PROBE_LANGUAGE_PACK = 'eng';
const OCR_FAST_RASTER_SCALE = 1.25;
const OCR_ACCURATE_RASTER_SCALE = 2.0;
const LOW_CONFIDENCE_THRESHOLD = 78;
const LOW_CONFIDENCE_TEXT_MIN = 40;
const LOW_CONFIDENCE_MAX_RETRY_PAGES = 6;
const CHUNK_SIZE = 5;

/** Write a partial text result to VFS and return its id (survives worker crash). */
async function savePartialResult(fs: IFileSystem, text: string): Promise<string> {
  const blob = new Blob([text], { type: 'text/plain' });
  const entry = await fs.write(blob);
  return entry.id;
}

function ocrRasterScale(mode: OcrMode): number {
  return mode === 'fast' ? OCR_FAST_RASTER_SCALE : OCR_ACCURATE_RASTER_SCALE;
}

function ocrPreprocessProfile(mode: OcrMode, retry = false): OcrPreprocessProfile {
  if (mode === 'fast') {
    return 'none';
  }
  return retry ? 'aggressive' : 'balanced';
}

function normalizeLanguagePack(raw: string | undefined): string {
  const input = (raw ?? '').trim().toLowerCase();
  if (!input) {
    return DEFAULT_LANGUAGE;
  }
  const tokens = input.split('+').map((part) => part.trim()).filter(Boolean);
  const unique = Array.from(new Set(tokens))
    .filter((token): token is SupportedOcrLanguage => SUPPORTED_LANGUAGES.includes(token as SupportedOcrLanguage));
  if (unique.length === 0) {
    return DEFAULT_LANGUAGE;
  }
  return unique.join('+');
}

export function enrichAutoLanguagePack(languagePack: string, sampleText: string): string {
  const tokens = new Set(languagePack.split('+').map((t) => t.trim()).filter(Boolean));
  if (/\p{Script=Latin}/u.test(sampleText)) {
    tokens.add('eng');
  }
  if (/\p{Script=Cyrillic}/u.test(sampleText)) {
    tokens.add('rus');
  }
  if (/\p{Script=Hiragana}|\p{Script=Katakana}/u.test(sampleText)) {
    // Kana decides the language. Japanese text also contains Han, and adding Chinese to the pack made
    // tesseract read kana as Chinese characters ("これは" -> "乙札伊"), which is the bug this guard stops.
    tokens.add('jpn');
    tokens.delete('chi_sim');
  } else if (/\p{Script=Han}/u.test(sampleText)) {
    tokens.add('chi_sim');
  }
  if (/\p{Script=Devanagari}/u.test(sampleText)) {
    tokens.add('hin');
  }
  return Array.from(tokens).join('+') || DEFAULT_LANGUAGE;
}

function parseOptions(input: Record<string, unknown> | undefined): OcrRunOptions {
  const languageMode = input?.languageMode === 'manual' ? 'manual' : 'auto';
  const language = normalizeLanguagePack(typeof input?.language === 'string' ? input.language : DEFAULT_LANGUAGE);
  const outputFormat = input?.outputFormat === 'json'
    ? 'json'
    : input?.outputFormat === 'searchable-pdf'
      ? 'searchable-pdf'
      : 'txt';
  const mode = input?.mode === 'fast' ? 'fast' : 'accurate';
  const preserveFormatting = input?.preserveFormatting !== false;
  const detectTables = input?.detectTables === true;
  // Only the modes the bench actually covers are accepted; anything else falls back
  // to the engine default so a typo in the call site cannot silently change quality.
  const rawPsm = Number(input?.psm);
  const psm = Object.values(OCR_PSM).includes(rawPsm as (typeof OCR_PSM)[keyof typeof OCR_PSM])
    ? rawPsm
    : undefined;
  return { languageMode, language, outputFormat, mode, preserveFormatting, detectTables, psm };
}

function analyzePages(results: Array<{ text: string; words: OcrWord[] }>, options: OcrRunOptions): PageAnalysis[] {
  return results.map((result) => {
    const tables = options.detectTables ? detectTablesFromWords(result.words) : [];
    const tableMarkdown = tables.length > 0 ? renderDetectedTablesAsMarkdown(tables) : '';
    const text = options.detectTables && tableMarkdown
      ? options.preserveFormatting
        ? [result.text.trim(), tableMarkdown].filter(Boolean).join('\n\n')
        : [result.text.trim(), tableMarkdown.replace(/\|/g, '\t').replace(/^\s*---.*$/gm, '').replace(/\n{3,}/g, '\n\n').trim()].filter(Boolean).join('\n\n')
      : result.text;
    return {
      text,
      words: result.words,
      tables,
    };
  });
}

function isLowConfidence(result: OcrChunkResult): boolean {
  const textLength = result.text.trim().length;
  if (typeof result.confidence !== 'number') {
    return textLength < LOW_CONFIDENCE_TEXT_MIN;
  }
  if (result.confidence < LOW_CONFIDENCE_THRESHOLD) {
    return true;
  }
  return result.confidence < LOW_CONFIDENCE_THRESHOLD + 5 && textLength < LOW_CONFIDENCE_TEXT_MIN * 2;
}

function scoreResult(result: OcrChunkResult): number {
  const confidence = typeof result.confidence === 'number' ? result.confidence : 0;
  const textScore = Math.min(result.text.trim().length / 10, 24);
  const wordScore = Math.min(result.words.length / 6, 16);
  return confidence + textScore + wordScore;
}

function emitFileProgress(
  emitProgress: Parameters<ToolLogicFunction>[0]['emitProgress'],
  fileIndex: number,
  fileCount: number,
  localPercent: number,
  detail?: ToolProgressDetail,
): void {
  const safeLocal = Math.max(0, Math.min(100, localPercent));
  const overall = Math.round(((fileIndex + safeLocal / 100) / fileCount) * 100);
  const progress = Math.max(0, Math.min(100, overall));
  if (!emitProgress) {
    return;
  }
  if (detail) {
    emitProgress({ progress, detail });
  } else {
    emitProgress(progress);
  }
}

export const run: ToolLogicFunction = async ({ inputIds, options: runOptions, fs, emitProgress }) => {
  if (inputIds.length === 0) {
    throw new Error('OCR PDF requires at least one input file');
  }

  const options = parseOptions(runOptions);
  const outputIds: string[] = [];
  const ocr = await createOcrEngine();

  try {
    const wantSearchablePdf = options.outputFormat === 'searchable-pdf';
    const recognizeChunk = async (input: Blob, language: string): Promise<OcrChunkResult> => {
      const recognized = await ocr.recognize(input, {
        language,
        detectLanguage: true,
        withPdf: wantSearchablePdf,
        psm: options.psm,
      });
      return {
        text: recognized.text,
        confidence: recognized.confidence,
        usedLanguage: recognized.usedLanguage,
        languageFallbackUsed: recognized.languageFallbackUsed,
        words: recognized.words,
        pdfBytes: recognized.pdfBytes,
      };
    };

    /**
     * Auto mode probes with English first because it is the cheapest and the most common. A blind
     * reading (Japanese/Chinese/Arabic pages come back as a few Latin fragments at low confidence)
     * gets every script model; a readable-but-unsure Latin reading gets only the Cyrillic probe,
     * because Cyrillic scans look like Latin at a plausible confidence ("СЧЕТ" -> "CHET", ~67).
     * A script probe replaces the English reading only when it is clearly more confident.
     */
    const resolveAutoLanguagePack = async (image: Blob, initialPack: string) => {
      const probe = await recognizeChunk(image, initialPack);
      const fallbackPack = enrichAutoLanguagePack(
        selectAutoOcrLanguagePack(detectDocumentLanguage(probe.text)),
        probe.text,
      );
      const probeLanguages = scriptProbesForProbe(probe);
      if (probeLanguages.length === 0) {
        return { probe, pack: fallbackPack, winner: null as null | { result: OcrChunkResult } };
      }
      const candidates: Array<{ language: ScriptProbeLanguage; text: string; confidence?: number | null }> = [];
      for (const language of probeLanguages) {
        try {
          const result = await recognizeChunk(image, language);
          candidates.push({ language, text: result.text, confidence: result.confidence });
        } catch {
          // A model that cannot load must not stop the run: the English result remains usable.
        }
      }
      const winner = pickScriptProbeWinner(candidates);
      const winnerCandidate = winner ? candidates.find((candidate) => candidate.language === winner) : undefined;
      if (!winner || !winnerCandidate || !isClearlyBetterScriptReading(winnerCandidate, probe)) {
        return { probe, pack: fallbackPack, winner: null as null | { result: OcrChunkResult } };
      }
      const winnerPack = enrichAutoLanguagePack(winner, winnerCandidate.text);
      const winnerResult = await recognizeChunk(image, winnerPack);
      return { probe, pack: winnerResult.usedLanguage || winner, winner: { result: winnerResult } };
    };

    for (let i = 0; i < inputIds.length; i += 1) {
      const updateFileProgress = (localPercent: number, detail?: ToolProgressDetail): void => {
        emitFileProgress(emitProgress, i, inputIds.length, localPercent, detail);
      };

      updateFileProgress(2);
      const entry = await fs.read(inputIds[i]);
      const blob = await entry.getBlob();
      const byteLength = blob.size;
      const mime = await entry.getType();
      updateFileProgress(8);

      let recognizedText = '';
      const initialLanguagePack = options.languageMode === 'manual' ? options.language : AUTO_PROBE_LANGUAGE_PACK;
      let finalLanguagePack = initialLanguagePack;
      let autoSecondPassApplied = false;
      let lowConfidenceRetryApplied = false;
      let lowConfidenceRetryCount = 0;
      const pageConfidence: number[] = [];
      const usedLanguages = new Set<string>();
      let languageFallbackUsed = false;
      let languageDetection = detectDocumentLanguage('');
      let pageLayers: Array<{ imageBlob: Blob; textPdfBytes?: Uint8Array }> = [];
      let pageAnalysis: PageAnalysis[] = [];
      let usedEmbeddedText = false;

      if (mime === 'application/pdf') {
        const embedded = await extractEmbeddedPdfText(blob);
        const text = embedded?.text ?? '';
        const letterCount = (text.match(/\p{L}/ug) || []).length;
        const wordCount = text.split(/\s+/).filter(Boolean).length;
        const hasEmbeddedText = letterCount >= 100 || (letterCount >= 20 && wordCount >= 8);
        if (hasEmbeddedText) {
          updateFileProgress(26);
          recognizedText = embedded?.text ?? '';
          pageAnalysis = [{
            text: recognizedText,
            words: [],
            tables: [],
          }];
          languageDetection = detectDocumentLanguage(recognizedText);
          usedEmbeddedText = true;
          updateFileProgress(78, {
            pageIndex: 0,
            pageCount: 1,
            completedPages: 1,
            partialText: recognizedText,
            partialOutputId: await savePartialResult(fs, recognizedText),
          });
        } else {
          updateFileProgress(20);
          // Emit progress before rasterization to reset the worker timeout window.
          // Rasterizing many pages can take 30+ seconds without intermediate progress,
          // which would trigger the 120s worker timeout and lose the user's work.
          updateFileProgress(22);

          const rasterizer = await createPdfRasterizer();
          if (!rasterizer) {
            throw new OcrPipelineError(
              'OCR_PDF_RASTERIZER_MISSING',
              'PDF OCR pipeline requires rasterizer integration (pdf.js -> image)',
            );
          }

          const rasterOptions = {
            scale: ocrRasterScale(options.mode),
            imageFormat: 'image/jpeg' as const,
          };
          const preprocessProfile = ocrPreprocessProfile(options.mode);
          const pageResults: OcrChunkResult[] = [];
          // Page images are only kept for a searchable PDF; a TXT/JSON run would otherwise pin every
          // rendered page in worker memory for nothing.
          const pageRenderImages: Blob[] = [];
          let probeLanguageResolved = false;
          let lowConfidenceRetriesThisDoc = 0;

          const pageCount = await rasterizer.forEachPage(blob, rasterOptions, async (info) => {
            const { pageIndex, pageCount: totalPages, blob: sourceImage } = info;
            updateFileProgress(24 + (pageIndex / Math.max(1, totalPages)) * 14);

            const ocrImage = await preprocessImageForOcr(sourceImage, preprocessProfile);
            if (wantSearchablePdf) {
              pageRenderImages.push(sourceImage);
            }

            let pageResult: OcrChunkResult;
            if (options.languageMode === 'auto' && !probeLanguageResolved) {
              const resolved = await resolveAutoLanguagePack(ocrImage, initialLanguagePack);
              finalLanguagePack = resolved.pack;
              autoSecondPassApplied = resolved.pack !== initialLanguagePack;
              probeLanguageResolved = true;
              pageResult = resolved.winner
                ? resolved.winner.result
                : resolved.pack !== initialLanguagePack
                  ? await recognizeChunk(ocrImage, resolved.pack)
                  : resolved.probe;
            } else {
              const languagePack = options.languageMode === 'auto' ? finalLanguagePack : initialLanguagePack;
              pageResult = await recognizeChunk(ocrImage, languagePack);
            }

            if (
              options.mode === 'accurate'
              && isLowConfidence(pageResult)
              && lowConfidenceRetriesThisDoc < LOW_CONFIDENCE_MAX_RETRY_PAGES
            ) {
              const aggressiveBlob = await preprocessImageForOcr(sourceImage, ocrPreprocessProfile(options.mode, true));
              const languagePack = options.languageMode === 'auto' ? finalLanguagePack : initialLanguagePack;
              const retried = await recognizeChunk(aggressiveBlob, languagePack);
              const oldScore = scoreResult(pageResult);
              const newScore = scoreResult(retried);
              if (newScore >= oldScore + 2 || (!isLowConfidence(retried) && isLowConfidence(pageResult))) {
                pageResult = retried;
              }
              lowConfidenceRetryApplied = true;
              lowConfidenceRetriesThisDoc += 1;
              lowConfidenceRetryCount = lowConfidenceRetriesThisDoc;
            }

            pageResults.push(pageResult);

            const partialAnalysis = analyzePages(
              pageResults.map((item) => ({ text: item.text, words: item.words })),
              options,
            );
            const partialText = partialAnalysis.map((page) => page.text).join('\n\n');

            // Write partial result to VFS every CHUNK_SIZE pages (survives worker crash)
            const partialOutputId = (
              (pageIndex + 1) % CHUNK_SIZE === 0
              || pageIndex + 1 === totalPages
            )
              ? await savePartialResult(fs, partialText)
              : undefined;

            updateFileProgress(38 + ((pageIndex + 1) / Math.max(1, totalPages)) * 50, {
              pageIndex,
              pageCount: totalPages,
              completedPages: pageIndex + 1,
              partialText,
              partialOutputId,
            });
          });

          if (pageCount === 0) {
            recognizedText = '';
          } else {
            pageAnalysis = analyzePages(pageResults.map((item) => ({ text: item.text, words: item.words })), options);
            recognizedText = pageAnalysis.map((item) => item.text).join('\n\n');
            if (wantSearchablePdf) {
              pageLayers = pageRenderImages.map((imageBlob, idx) => ({
                imageBlob,
                textPdfBytes: pageResults[idx]?.pdfBytes,
              }));
            }
            languageDetection = detectDocumentLanguage(recognizedText);
            for (const item of pageResults) {
              usedLanguages.add(item.usedLanguage);
              if (typeof item.confidence === 'number') {
                pageConfidence.push(item.confidence);
              }
              languageFallbackUsed ||= item.languageFallbackUsed;
            }
          }
        }
      } else {
        const preparedBlob = await preprocessImageForOcr(blob, ocrPreprocessProfile(options.mode));
        const imageRenderBlob = wantSearchablePdf
          ? blob.type === 'image/png' || blob.type === 'image/jpeg' || blob.type === 'image/jpg'
            ? blob
            : preparedBlob
          : null;
        updateFileProgress(24);
        if (options.languageMode === 'auto') {
          const resolved = await resolveAutoLanguagePack(preparedBlob, initialLanguagePack);
          updateFileProgress(48);
          finalLanguagePack = resolved.pack;

          let finalResult = resolved.winner
            ? resolved.winner.result
            : resolved.pack !== initialLanguagePack
              ? await recognizeChunk(preparedBlob, resolved.pack)
              : resolved.probe;
          autoSecondPassApplied = finalLanguagePack !== initialLanguagePack;

          if (options.mode === 'accurate' && isLowConfidence(finalResult)) {
            const aggressiveBlob = await preprocessImageForOcr(blob, ocrPreprocessProfile(options.mode, true));
            const retried = await recognizeChunk(aggressiveBlob, finalLanguagePack);
            if (scoreResult(retried) >= scoreResult(finalResult) + 2 || (!isLowConfidence(retried) && isLowConfidence(finalResult))) {
              finalResult = retried;
            }
            lowConfidenceRetryApplied = true;
            lowConfidenceRetryCount = 1;
            updateFileProgress(72);
          }

          updateFileProgress(80);
          pageAnalysis = analyzePages([{ text: finalResult.text, words: finalResult.words }], options);
          recognizedText = pageAnalysis[0]?.text ?? finalResult.text;
          pageLayers = imageRenderBlob
            ? [{ imageBlob: imageRenderBlob, textPdfBytes: finalResult.pdfBytes }]
            : [];
          languageDetection = detectDocumentLanguage(recognizedText);
          usedLanguages.add(finalResult.usedLanguage);
          if (typeof finalResult.confidence === 'number') {
            pageConfidence.push(finalResult.confidence);
          }
          languageFallbackUsed = finalResult.languageFallbackUsed;
        } else {
          let recognized = await recognizeChunk(preparedBlob, initialLanguagePack);
          if (options.mode === 'accurate' && isLowConfidence(recognized)) {
            const aggressiveBlob = await preprocessImageForOcr(blob, ocrPreprocessProfile(options.mode, true));
            const retried = await recognizeChunk(aggressiveBlob, initialLanguagePack);
            if (scoreResult(retried) >= scoreResult(recognized) + 2 || (!isLowConfidence(retried) && isLowConfidence(recognized))) {
              recognized = retried;
            }
            lowConfidenceRetryApplied = true;
            lowConfidenceRetryCount = 1;
            updateFileProgress(70);
          }

          updateFileProgress(80);
          pageAnalysis = analyzePages([{ text: recognized.text, words: recognized.words }], options);
          recognizedText = pageAnalysis[0]?.text ?? recognized.text;
          pageLayers = imageRenderBlob
            ? [{ imageBlob: imageRenderBlob, textPdfBytes: recognized.pdfBytes }]
            : [];
          languageDetection = detectDocumentLanguage(recognizedText);
          usedLanguages.add(recognized.usedLanguage);
          if (typeof recognized.confidence === 'number') {
            pageConfidence.push(recognized.confidence);
          }
          languageFallbackUsed = recognized.languageFallbackUsed;
        }

        updateFileProgress(88, {
          pageIndex: 0,
          pageCount: 1,
          completedPages: 1,
          partialText: recognizedText,
          partialOutputId: await savePartialResult(fs, recognizedText),
        });
      }

      const fontProfile = buildFontSupportProfile(recognizedText, languageDetection);
      const averageConfidence = pageConfidence.length > 0
        ? Number((pageConfidence.reduce((sum, value) => sum + value, 0) / pageConfidence.length).toFixed(2))
        : null;

      const payload = {
        sourceFileId: entry.id,
        sourceMime: mime,
        sourceBytes: byteLength,
        ocr: {
          mode: options.mode,
          languageMode: options.languageMode,
          preserveFormatting: options.preserveFormatting,
          detectTables: options.detectTables,
          requestedLanguage: initialLanguagePack,
          suggestedLanguagePack: options.languageMode === 'auto' ? finalLanguagePack : null,
          autoSecondPassApplied: options.languageMode === 'auto' ? autoSecondPassApplied : false,
          lowConfidenceRetryApplied,
          lowConfidenceRetryCount,
          usedLanguages: Array.from(usedLanguages),
          averageConfidence,
          languageFallbackUsed,
          usedEmbeddedText,
        },
        languageDetection,
        fontSupport: fontProfile,
        recognizedText,
        pages: pageAnalysis.map((page, index) => ({
          index,
          text: page.text,
          tables: page.tables.map((table) => ({
            columns: table.columns,
            rows: table.rows.map((row) => row.cells.slice(0, table.columns).map((cell) => cell.text)),
          })),
        })),
      };

      const txtReport = new Blob([payload.recognizedText], { type: 'text/plain' });

      const reportBlob = options.outputFormat === 'searchable-pdf'
        ? await (async () => {
          if (usedEmbeddedText && mime === 'application/pdf') {
            // The source PDF already has a text layer; return PDF to preserve searchable preview/download UX.
            return blob;
          }
          if (pageLayers.length === 0) {
            throw new Error('Cannot create Searchable PDF: no page layers available from OCR');
          }
          if (pageLayers.every((page) => !page.textPdfBytes)) {
            throw new Error('Cannot create Searchable PDF: OCR produced no text layer for this document');
          }
          try {
            return await buildSearchablePdfFromImages(pageLayers);
          } catch (err) {
            throw new Error(
              `Failed to build Searchable PDF: ${err instanceof Error ? err.message : 'unknown error'}`,
            );
          }
        })()
        : options.outputFormat === 'json'
          ? new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
          : txtReport;

      updateFileProgress(92);
      const out = await fs.write(reportBlob);
      outputIds.push(out.id);

      updateFileProgress(100);
    }

    return { outputIds };
  } finally {
    await ocr.terminate?.();
  }
};
