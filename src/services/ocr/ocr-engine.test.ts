import assert from 'node:assert/strict';
import test from 'node:test';
import { createOcrEngine, createOcrEngineFrom, DEFAULT_OCR_PSM, OCR_PSM, type TesseractModule } from './ocr-engine';

test('createOcrEngine rejects direct PDF input', async () => {
  const engine = await createOcrEngine();
  await assert.rejects(
    () => engine.recognize(new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' })),
    (error) =>
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      ((error as { code?: unknown }).code === 'OCR_UNSUPPORTED_INPUT' ||
        (error as { code?: unknown }).code === 'OCR_ENGINE_UNAVAILABLE'),
  );
});

/**
 * The engine used to run on Tesseract's default page segmentation (3). Measured on
 * .tmp/ocr-bench that mode drops whole fragments: the two-column fixture lost every
 * "line N" label (CER 43.5%) and Japanese clean pages averaged 27.5% CER, against
 * 2.8% / 2.3% with a single uniform block (6). These tests pin the mode we send.
 */
function fakeTesseract() {
  const calls: Array<{ kind: string; payload: unknown }> = [];
  const worker = {
    async recognize() {
      calls.push({ kind: 'recognize', payload: null });
      return { data: { text: 'ok', confidence: 90, words: [] } };
    },
    async reinitialize(langs?: string) {
      calls.push({ kind: 'reinitialize', payload: langs });
      return undefined;
    },
    async setParameters(params: Record<string, unknown>) {
      calls.push({ kind: 'setParameters', payload: params });
      return undefined;
    },
    async terminate() {
      calls.push({ kind: 'terminate', payload: null });
      return undefined;
    },
  };
  const module = {
    async createWorker() {
      calls.push({ kind: 'createWorker', payload: null });
      return worker;
    },
    async recognize() {
      return { data: { text: '', confidence: 0, words: [] } };
    },
  } as unknown as TesseractModule;
  return { module, calls };
}

const psmCalls = (calls: Array<{ kind: string; payload: unknown }>) =>
  calls.filter((call) => call.kind === 'setParameters').map((call) => (call.payload as Record<string, unknown>).tessedit_pageseg_mode);

test('default page segmentation is a single uniform block, not the auto mode', async () => {
  const { module, calls } = fakeTesseract();
  const engine = createOcrEngineFrom(module);
  await engine.recognize(new Blob([new Uint8Array([1])], { type: 'image/png' }), { language: 'eng' });

  assert.equal(DEFAULT_OCR_PSM, 6);
  assert.deepEqual(psmCalls(calls), ['6']);
  await engine.terminate?.();
});

test('an explicit PSM reaches the worker and is not re-sent for the same value', async () => {
  const { module, calls } = fakeTesseract();
  const engine = createOcrEngineFrom(module);
  const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });

  await engine.recognize(blob, { language: 'eng', psm: OCR_PSM.SINGLE_COLUMN });
  await engine.recognize(blob, { language: 'eng', psm: OCR_PSM.SINGLE_COLUMN });

  assert.deepEqual(psmCalls(calls), ['4']);
  await engine.terminate?.();
});

test('switching language re-applies the page segmentation mode', async () => {
  const { module, calls } = fakeTesseract();
  const engine = createOcrEngineFrom(module);
  const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });

  await engine.recognize(blob, { language: 'eng' });
  await engine.recognize(blob, { language: 'deu' });

  // reinitialize drops worker parameters in tesseract.js, so PSM must be sent again
  assert.deepEqual(psmCalls(calls), ['6', '6']);
  assert.deepEqual(
    calls.filter((call) => call.kind === 'reinitialize').map((call) => call.payload),
    ['deu'],
  );
  await engine.terminate?.();
});
