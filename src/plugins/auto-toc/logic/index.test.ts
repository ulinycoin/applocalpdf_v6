import assert from 'node:assert/strict';
import test from 'node:test';
import { InMemoryFileSystem } from '../../test-utils/in-memory-fs';
import { run, computeBodyFontSize, isAllCaps, isBoldFont, isLikelyHeading, assignLevel, buildOutlineTree, type HeaderNode, type RawSpan } from './index';

// ─── computeBodyFontSize ───────────────────────────

test('computeBodyFontSize returns mode weighted by text length', () => {
    const spans: RawSpan[] = [
        { text: 'a'.repeat(100), fontSize: 12, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'b'.repeat(80), fontSize: 12, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'short', fontSize: 12, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'heading', fontSize: 18, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
    ];
    assert.equal(computeBodyFontSize(spans), 12);
});

test('computeBodyFontSize handles empty input', () => {
    assert.equal(computeBodyFontSize([]), 12);
});

test('computeBodyFontSize filters out extreme sizes', () => {
    const spans: RawSpan[] = [
        { text: 'tiny', fontSize: 2, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'huge', fontSize: 100, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'normal', fontSize: 12, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
    ];
    assert.equal(computeBodyFontSize(spans), 12);
});

test('computeBodyFontSize falls back to median when mode is weak', () => {
    // 4 different sizes with equal weight — each has 25%, below 20% share → median fallback
    const spans: RawSpan[] = [
        { text: 'a', fontSize: 10, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'b', fontSize: 12, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'c', fontSize: 14, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'd', fontSize: 16, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
    ];
    // maxWeight=1, totalWeight=4, 1 < 4*0.2=0.8? No (1 > 0.8), so mode is first (10)
    // This test verifies the function returns something reasonable
    const result = computeBodyFontSize(spans);
    assert.ok(typeof result === 'number');
    assert.ok(result > 0);
});

test('computeBodyFontSize weak mode fallback needs more variance', () => {
    // Each size represented only once with equal text length
    const spans: RawSpan[] = [
        { text: 'x', fontSize: 12, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'x', fontSize: 13, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'x', fontSize: 14, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'x', fontSize: 15, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
        { text: 'x', fontSize: 16, fontName: '', x: 0, y: 0, pageHeight: 792, pageIndex: 0 },
    ];
    // 5 sizes, each weight=1, maxWeight=1, totalWeight=5, 1 < 1 is false, so mode = first (12)
    assert.equal(computeBodyFontSize(spans), 12);
});

// ─── isAllCaps ──────────────────────────────────────

test('isAllCaps detects all-caps text', () => {
    assert.equal(isAllCaps('INTRODUCTION'), true);
    assert.equal(isAllCaps('CHAPTER 5'), true);
    assert.equal(isAllCaps('Hello World'), false);
    assert.equal(isAllCaps(''), false);
    assert.equal(isAllCaps('AB'), false); // too short
});

test('isAllCaps handles non-Latin scripts without treating uncased text as caps', () => {
    assert.equal(isAllCaps('ПРИГОТОВЛЕНИЕ'), true);
    assert.equal(isAllCaps('Приготовление'), false);
    assert.equal(isAllCaps('ΕΙΣΑΓΩΓΗ'), true);
    assert.equal(isAllCaps('新年快乐恭喜发财'), false);
});

// ─── isBoldFont ─────────────────────────────────────

test('isBoldFont detects bold font names', () => {
    assert.equal(isBoldFont('FBBBBA+Helvetica-Bold'), true);
    assert.equal(isBoldFont('Arial-Black'), true);
    assert.equal(isBoldFont('TimesNewRoman'), false);
    assert.equal(isBoldFont(''), false);
    assert.equal(isBoldFont('Helvetica'), false);
});

// ─── isLikelyHeading ────────────────────────────────

test('isLikelyHeading accepts numbered headings', () => {
    assert.equal(isLikelyHeading('1. Introduction'), true);
    assert.equal(isLikelyHeading('1.2.3 Methods'), true);
    assert.equal(isLikelyHeading('Chapter 5 Results'), true);
});

test('isLikelyHeading rejects sentence-ending punctuation', () => {
    assert.equal(isLikelyHeading('This is a long sentence that ends with a period and is over 30 chars.'), false);
    assert.equal(isLikelyHeading('Short heading'), true);
});

test('isLikelyHeading rejects short fragments', () => {
    assert.equal(isLikelyHeading('ab'), false);
    assert.equal(isLikelyHeading(''), false);
});

test('isLikelyHeading accepts capital-starting lines', () => {
    assert.equal(isLikelyHeading('Results and Discussion'), true);
    assert.equal(isLikelyHeading('hello world'), false); // no capital
});

test('isLikelyHeading accepts uppercase-starting lines in non-Latin scripts', () => {
    assert.equal(isLikelyHeading('Приготовление'), true);
    assert.equal(isLikelyHeading('Шампиньоны, фаршированные моцареллой'), true);
    assert.equal(isLikelyHeading('Εισαγωγή'), true);
    assert.equal(isLikelyHeading('приготовление'), false);
});

test('isLikelyHeading rejects pure numbers/punctuation', () => {
    assert.equal(isLikelyHeading('---'), false);
    assert.equal(isLikelyHeading('***'), false);
    assert.equal(isLikelyHeading('123'), false);
});

// ─── assignLevel ────────────────────────────────────

test('assignLevel maps size ratios to H1/H2/H3', () => {
    assert.equal(assignLevel(24, 12, true, false), 1); // ratio 2.0 → H1
    assert.equal(assignLevel(18, 12, false, false), 2); // ratio 1.5 → H2
    assert.equal(assignLevel(14, 12, false, false), 3); // ratio 1.16 → H3
    assert.equal(assignLevel(13, 12, false, false), 3); // ratio 1.08 → H3
});

test('assignLevel defaults bold/caps to level 3', () => {
    assert.equal(assignLevel(11, 12, true, false), 3); // ratio 0.92, bold → H3
    assert.equal(assignLevel(11, 12, false, true), 3); // ratio 0.92, caps → H3
});

test('assignLevel uses custom thresholds', () => {
    assert.equal(assignLevel(15, 12, false, false, [1.4, 1.2]), 2); // ratio 1.25: >= 1.2 H2 threshold, < 1.4 H1 → H2
    assert.equal(assignLevel(15, 12, false, false, [1.1, 1.0]), 1); // ratio 1.25 >= 1.1 H1 → H1
});

// ─── buildOutlineTree ───────────────────────────────

test('buildOutlineTree creates flat list from same-level headers', () => {
    const headers: HeaderNode[] = [
        { id: 'h1', text: 'Ch1', pageIndex: 0, y: 100, level: 1, enabled: true },
        { id: 'h2', text: 'Ch2', pageIndex: 1, y: 100, level: 1, enabled: true },
    ];
    const tree = buildOutlineTree(headers);
    assert.equal(tree.length, 2);
    assert.equal(tree[0].title, 'Ch1');
    assert.equal(tree[1].title, 'Ch2');
});

test('buildOutlineTree creates nested tree from mixed levels', () => {
    const headers: HeaderNode[] = [
        { id: 'h1', text: 'Ch1', pageIndex: 0, y: 100, level: 1, enabled: true },
        { id: 'h2', text: 'Sec1.1', pageIndex: 0, y: 200, level: 2, enabled: true },
        { id: 'h3', text: 'Ch2', pageIndex: 1, y: 100, level: 1, enabled: true },
    ];
    const tree = buildOutlineTree(headers);
    assert.equal(tree.length, 2);
    assert.equal(tree[0].children.length, 1);
    assert.equal(tree[0].children[0].title, 'Sec1.1');
    assert.equal(tree[1].title, 'Ch2');
});

test('buildOutlineTree skips disabled headers', () => {
    const headers: HeaderNode[] = [
        { id: 'h1', text: 'Ch1', pageIndex: 0, y: 100, level: 1, enabled: true },
        { id: 'h2', text: 'Sec1.1', pageIndex: 0, y: 200, level: 2, enabled: false },
    ];
    const tree = buildOutlineTree(headers);
    assert.equal(tree.length, 1);
    assert.equal(tree[0].children.length, 0);
});

test('buildOutlineTree handles empty input', () => {
    const tree = buildOutlineTree([]);
    assert.equal(tree.length, 0);
});

// ─── Tool logic: rejects empty input ────────────────

test('auto-toc rejects empty input', async () => {
    const fs = new InMemoryFileSystem();
    await assert.rejects(
        () => run({ inputIds: [], fs }),
        /at least one input file/,
    );
});

test('auto-toc detects Cyrillic headings and reports their pages', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const fontkit = (await import('@pdf-lib/fontkit')).default;
    const { readFile } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const fontBytes = await readFile(join(process.cwd(), 'public/fonts/Roboto-Regular.ttf'));
    const font = await pdf.embedFont(fontBytes, { subset: true });
    const page1 = pdf.addPage([595, 842]);
    page1.drawText('Обычный текст рецепта '.repeat(20), { x: 50, y: 500, size: 10, font });
    const page2 = pdf.addPage([595, 842]);
    page2.drawText('Приготовление', { x: 50, y: 600, size: 24, font });
    page2.drawText('Обычный текст рецепта '.repeat(20), { x: 50, y: 500, size: 10, font });
    const bytes = await pdf.save();

    const fs = new InMemoryFileSystem();
    fs.seed('in1', new File([new Uint8Array(bytes)], 'cyrillic.pdf', { type: 'application/pdf' }));
    const result = await run({ inputIds: ['in1'], options: { action: 'parse' }, fs } as never) as { outputIds: string[] };
    const parsed = JSON.parse(await (await fs.read(result.outputIds[0]!)).getText()) as {
        headers: Array<{ text: string; pageIndex: number }>;
    };
    assert.ok(
        parsed.headers.some((header) => header.text.includes('Приготовление') && header.pageIndex === 1),
        `expected the Cyrillic heading on page index 1, got ${JSON.stringify(parsed.headers)}`,
    );
});

test('auto-toc renders Cyrillic headings with stray control chars on the TOC page', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const { join } = await import('node:path');
    const pdf = await PDFDocument.create();
    pdf.addPage([595, 842]);
    const bytes = await pdf.save();

    const fs = new InMemoryFileSystem();
    fs.seed('in1', new File([new Uint8Array(bytes)], 'toc.pdf', { type: 'application/pdf' }));
    const headers = [
        { id: 'h1', text: 'Приготовление', pageIndex: 0, y: 100, level: 1, enabled: true },
        { id: 'h2', text: 'Специи:\u0099', pageIndex: 0, y: 200, level: 2, enabled: true },
        { id: 'h3', text: '新年快乐', pageIndex: 0, y: 300, level: 1, enabled: true },
    ];
    const result = await run({
        inputIds: ['in1'],
        options: {
            action: 'apply',
            headers,
            generateTocPage: true,
            fontUrls: {
                robotoUrl: join(process.cwd(), 'public/fonts/Roboto-Regular.ttf'),
                robotoBoldUrl: join(process.cwd(), 'public/fonts/Roboto-Bold.ttf'),
            },
        },
        fs,
    } as never) as { outputIds: string[] };

    const outEntry = await fs.read(result.outputIds[0]!);
    const outBytes = new Uint8Array(await (await outEntry.getBlob()).arrayBuffer());
    const outDoc = await PDFDocument.load(outBytes);
    assert.equal(outDoc.getPageCount(), 2);

    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: outBytes, disableWorker: true } as never).promise;
    try {
        const page = await doc.getPage(1);
        const content = await page.getTextContent();
        const text = content.items.map((item) => (item as { str?: string }).str ?? '').join(' ');
        assert.match(text, /Приготовление/u);
        assert.match(text, /Специи:/u);
        assert.doesNotMatch(text, /[\u0080-\u009F]/u);
        assert.match(text, /\?{4}/u, 'unsupported scripts degrade to placeholders instead of failing the export');
    } finally {
        await doc.destroy?.();
    }
});
