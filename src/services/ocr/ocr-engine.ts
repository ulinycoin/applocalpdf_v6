import { OcrPipelineError } from './ocr-errors';
import { detectDocumentLanguage, type LanguageDetectionResult } from './language-detector';

export interface OcrResult {
  text: string;
  confidence: number | null;
  requestedLanguage: string;
  usedLanguage: string;
  languageFallbackUsed: boolean;
  detectedLanguage?: LanguageDetectionResult;
  words: OcrWord[];
  /**
   * Single-page searchable PDF produced by Tesseract itself. Its glyph-less font carries a ToUnicode
   * map for every recognized character, so the text layer works for Cyrillic, CJK and Arabic — a
   * pdf-lib overlay with the bundled Latin/Cyrillic fonts silently dropped the rest.
   */
  pdfBytes?: Uint8Array;
}

/**
 * Page segmentation mode. Measured on `.tmp/ocr-bench` (8 documents, three
 * degradation levels, 200 dpi): the engine used to run on Tesseract's default 3
 * (auto page segmentation), which silently dropped whole fragments — the
 * two-column fixture lost every "line N" label (CER 43.5%), Japanese clean pages
 * averaged 27.5% CER. Single uniform block (6) gives 2.8% / 2.3% on the same
 * corpus and is never worse than 4 in the degraded variants, so it is the default.
 */
export const OCR_PSM = {
  /** One column of text of variable sizes — receipts, letters with a header. */
  SINGLE_COLUMN: 4,
  /** One uniform block of text — the default for a normal document page. */
  SINGLE_BLOCK: 6,
  /** Sparse text, no assumed order — labels scattered over a form. */
  SPARSE_TEXT: 11,
} as const;

export const DEFAULT_OCR_PSM: number = OCR_PSM.SINGLE_BLOCK;

export interface OcrRecognizeOptions {
  language?: string;
  detectLanguage?: boolean;
  /** Ask for Tesseract's single-page searchable PDF alongside the text. */
  withPdf?: boolean;
  /** Page segmentation mode; see OCR_PSM. Defaults to DEFAULT_OCR_PSM. */
  psm?: number;
}

export interface OcrWord {
  text: string;
  confidence: number | null;
  bbox: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
}

export interface OcrEngine {
  recognize(blob: Blob, options?: OcrRecognizeOptions): Promise<OcrResult>;
  terminate?(): Promise<void>;
}

class FallbackOcrEngine implements OcrEngine {
  async recognize(): Promise<OcrResult> {
    throw new OcrPipelineError('OCR_ENGINE_UNAVAILABLE', 'OCR engine is unavailable');
  }
}

interface TesseractResult {
  data?: {
    text?: string;
    confidence?: number;
    words?: TesseractWord[];
    pdf?: number[];
  };
}

interface TesseractWord {
  text?: string;
  confidence?: number;
  bbox?: { x0?: number; y0?: number; x1?: number; y1?: number };
}

interface TesseractWorker {
  recognize(
    image: Blob,
    options?: any,
    output?: any,
  ): Promise<TesseractResult>;
  reinitialize(
    langs?: string,
    oem?: number,
    config?: any,
  ): Promise<any>;
  setParameters(params: Record<string, unknown>): Promise<unknown>;
  terminate(): Promise<any>;
}

export interface TesseractModule {
  createWorker(
    langs?: string,
    oem?: number,
    options?: {
      corePath?: string;
      langPath?: string;
      workerBlobURL?: boolean;
      workerPath?: string;
      cacheMethod?: string;
    },
  ): Promise<TesseractWorker>;
  recognize(
    input: Blob,
    language: string,
    options?: {
      corePath?: string;
      langPath?: string;
      workerBlobURL?: boolean;
      workerPath?: string;
      cacheMethod?: string;
    },
  ): Promise<TesseractResult>;
}

const TESSERACT_CACHE_METHOD = 'indexeddb';

// Vite serves public/ files from root, not from BASE_URL (/app/)
// On Vercel, vendor files are also at root (/vendor/...)
// So we always use root-relative paths regardless of BASE_URL
const isDev = typeof import.meta.env !== 'undefined' ? import.meta.env.DEV : false;
const baseUrl = typeof import.meta.env !== 'undefined' ? import.meta.env.BASE_URL : '/app/';
const VENDOR_ROOT = isDev ? `${baseUrl || '/app/'}` : '/';

function resolveAppAssetPath(relativePath: string): string {
  return `${VENDOR_ROOT}${relativePath.replace(/^\//, '')}`;
}

const TESSERACT_WORKER_PATH = resolveAppAssetPath('vendor/tesseract/worker.min.js');
const TESSERACT_CORE_PATH = resolveAppAssetPath('vendor/tesseract/core');
const TESSERACT_LANG_PATH = resolveAppAssetPath('vendor/tesseract/lang');

function isLanguagePackError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /language|traineddata|load|fetch|worker|network|import/i.test(message);
}

function buildLanguageFallbackChain(requestedLanguage: string): string[] {
  const normalized = requestedLanguage
    .split('+')
    .map((token) => token.trim())
    .filter(Boolean);

  const unique = Array.from(new Set(normalized));
  if (unique.length === 0) {
    return ['eng'];
  }

  const chain: string[] = [];
  chain.push(unique.join('+'));

  if (unique.length > 1) {
    if (unique.includes('eng')) {
      chain.push('eng');
    }

    for (const token of unique) {
      chain.push(token);
    }

    const nonEnglish = unique.filter((token) => token !== 'eng');
    if (nonEnglish.length > 0) {
      chain.push(nonEnglish[0]!);
    }
  } else {
    chain.push('eng');
  }

  return Array.from(new Set(chain.filter(Boolean)));
}

function normalizeWords(words: TesseractWord[] | undefined): OcrWord[] {
  if (!Array.isArray(words)) {
    return [];
  }
  return words
    .map((word) => {
      const text = (word.text ?? '').trim();
      const x0 = Number(word.bbox?.x0);
      const y0 = Number(word.bbox?.y0);
      const x1 = Number(word.bbox?.x1);
      const y1 = Number(word.bbox?.y1);
      if (!text || !Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) {
        return null;
      }
      return {
        text,
        confidence: typeof word.confidence === 'number' ? Number(word.confidence.toFixed(2)) : null,
        bbox: { x0, y0, x1, y1 },
      } satisfies OcrWord;
    })
    .filter((word): word is OcrWord => word !== null);
}

class TesseractOcrEngine implements OcrEngine {
  private worker: TesseractWorker | null = null;
  private currentLanguage: string | null = null;
  private currentPsm: number | null = null;

  constructor(private readonly tesseract: TesseractModule) { }

  private async getWorker(language: string, psm: number): Promise<TesseractWorker> {
    if (this.worker) {
      if (this.currentLanguage !== language) {
        await this.worker.reinitialize(language, 1);
        this.currentLanguage = language;
        // reinitialize replaces the worker's parameter set, so PSM has to be re-applied
        this.currentPsm = null;
      }
    } else {
      this.worker = await this.tesseract.createWorker(language, 1, {
        workerPath: TESSERACT_WORKER_PATH,
        corePath: TESSERACT_CORE_PATH,
        langPath: TESSERACT_LANG_PATH,
        workerBlobURL: false,
        cacheMethod: TESSERACT_CACHE_METHOD,
      });
      this.currentLanguage = language;
      this.currentPsm = null;
    }

    if (this.currentPsm !== psm) {
      await this.worker.setParameters({ tessedit_pageseg_mode: String(psm) });
      this.currentPsm = psm;
    }
    return this.worker;
  }

  private async runRecognize(blob: Blob, language: string, withPdf: boolean, psm: number): Promise<OcrResult> {
    const worker = await this.getWorker(language, psm);
    const result = withPdf
      ? await worker.recognize(blob, { pdfTextOnly: true }, { pdf: true })
      : await worker.recognize(blob);
    return {
      text: result.data?.text ?? '',
      confidence: typeof result.data?.confidence === 'number' ? Number(result.data.confidence.toFixed(2)) : null,
      requestedLanguage: language,
      usedLanguage: language,
      languageFallbackUsed: false,
      words: normalizeWords(result.data?.words),
      pdfBytes: result.data?.pdf ? Uint8Array.from(result.data.pdf) : undefined,
    };
  }

  async recognize(blob: Blob, options: OcrRecognizeOptions = {}): Promise<OcrResult> {
    if (blob.type === 'application/pdf') {
      throw new OcrPipelineError('OCR_UNSUPPORTED_INPUT', 'OCR engine does not accept PDF blob directly');
    }

    const requestedLanguage = options.language?.trim() || 'eng';
    const psm = options.psm ?? DEFAULT_OCR_PSM;
    const fallbackChain = buildLanguageFallbackChain(requestedLanguage);
    let lastLanguageError: unknown = null;

    for (let i = 0; i < fallbackChain.length; i += 1) {
      const candidateLanguage = fallbackChain[i]!;
      try {
        const result = await this.runRecognize(blob, candidateLanguage, options.withPdf === true, psm);
        if (options.detectLanguage) {
          result.detectedLanguage = detectDocumentLanguage(result.text);
        }
        return {
          ...result,
          requestedLanguage,
          languageFallbackUsed: candidateLanguage !== requestedLanguage,
        };
      } catch (error) {
        if (!isLanguagePackError(error)) {
          throw new OcrPipelineError(
            'OCR_RECOGNITION_FAILED',
            `OCR failed: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
        }
        lastLanguageError = error;
      }
    }

    throw new OcrPipelineError(
      'OCR_LANGUAGE_PACK_UNAVAILABLE',
      `OCR language pack "${requestedLanguage}" is unavailable${lastLanguageError instanceof Error && lastLanguageError.message ? `: ${lastLanguageError.message}` : ''}`,
    );
  }

  async terminate(): Promise<void> {
    if (this.worker) {
      await this.worker.terminate();
      this.worker = null;
      this.currentLanguage = null;
      this.currentPsm = null;
    }
  }
}

/** Test seam: build an engine around an already-resolved tesseract module. */
export function createOcrEngineFrom(module: TesseractModule): OcrEngine {
  return new TesseractOcrEngine(module);
}

export async function createOcrEngine(): Promise<OcrEngine> {
  try {
    const mod = (await import('tesseract.js')) as { recognize?: unknown; createWorker?: unknown };
    if (typeof mod.createWorker !== 'function') {
      return new FallbackOcrEngine();
    }
    return createOcrEngineFrom(mod as unknown as TesseractModule);
  } catch {
    return new FallbackOcrEngine();
  }
}
