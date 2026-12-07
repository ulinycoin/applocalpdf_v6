import { parsePdfTextOperators } from '../pdf-content-stream-parser';

/**
 * Finds text that a later drawing operation paints over inside one content stream.
 *
 * The check is deliberately mechanical: same stream, painter's order. When a fill or an image is
 * drawn after a text run and covers its centre, a viewer shows the paint, not the glyphs — while the
 * text operators stay in the file and still extract. That is the failure mode of a fake redaction
 * that only stamps a box on top.
 *
 * It does not prove a leak either way: a paint with transparency, or text hidden inside a form
 * XObject, is outside this pass, so the report counts what it found and names that limit.
 */

export interface TextRunBox {
  text: string;
  /** PDF user-space x of the first glyph, baseline. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Byte offset of the text operator inside the stream, used for painter's order. */
  offset: number;
}

export interface PaintRegion {
  kind: 'fill' | 'image';
  /** Lower-left and upper-right corners in user space. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
  /** Byte offset of the operator that painted the region. */
  offset: number;
}

export interface CoveredText {
  text: string;
  kind: PaintRegion['kind'];
  color?: string;
  /** Bounding box of the run in PDF user space, for callers that need to remove it. */
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function multiply(m: Matrix, n: Matrix): Matrix {
  return {
    a: m.a * n.a + m.b * n.c,
    b: m.a * n.b + m.b * n.d,
    c: m.c * n.a + m.d * n.c,
    d: m.c * n.b + m.d * n.d,
    e: m.e * n.a + m.f * n.c + n.e,
    f: m.e * n.b + m.f * n.d + n.f,
  };
}

function apply(m: Matrix, x: number, y: number): { x: number; y: number } {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}

function isOperatorChar(char: string): boolean {
  return /[A-Za-z'"*]/.test(char);
}

interface RawToken {
  type: 'num' | 'name' | 'op' | 'string' | 'array' | 'dict';
  value: string | number;
  offset: number;
}

function skipLiteralString(content: string, start: number): number {
  let depth = 0;
  let index = start;
  while (index < content.length) {
    const char = content[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
    index += 1;
  }
  return content.length;
}

function skipHexString(content: string, start: number): number {
  const end = content.indexOf('>', start);
  return end === -1 ? content.length : end + 1;
}

/** Tokenizes the subset of content-stream syntax needed for painter's order. */
export function tokenizeContent(content: string): RawToken[] {
  const tokens: RawToken[] = [];
  let index = 0;
  while (index < content.length) {
    const char = content[index]!;
    if (char === '%') {
      while (index < content.length && content[index] !== '\n' && content[index] !== '\r') {
        index += 1;
      }
      continue;
    }
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === '(') {
      const end = skipLiteralString(content, index);
      tokens.push({ type: 'string', value: content.slice(index, end), offset: index });
      index = end;
      continue;
    }
    if (char === '<' && content[index + 1] === '<') {
      const end = content.indexOf('>>', index + 2);
      const stop = end === -1 ? content.length : end + 2;
      tokens.push({ type: 'dict', value: content.slice(index, stop), offset: index });
      index = stop;
      continue;
    }
    if (char === '<') {
      const end = skipHexString(content, index);
      tokens.push({ type: 'string', value: content.slice(index, end), offset: index });
      index = end;
      continue;
    }
    if (char === '/') {
      let end = index + 1;
      while (end < content.length && !/\s|[()<>[\]{}%/]/u.test(content[end]!)) {
        end += 1;
      }
      tokens.push({ type: 'name', value: content.slice(index + 1, end), offset: index });
      index = end;
      continue;
    }
    if (char === '[' || char === ']') {
      tokens.push({ type: 'array', value: char, offset: index });
      index += 1;
      continue;
    }
    if (/[0-9.+-]/.test(char)) {
      let end = index + 1;
      while (end < content.length && /[0-9.+-eE]/.test(content[end]!)) {
        end += 1;
      }
      const raw = content.slice(index, end);
      const parsed = Number(raw);
      tokens.push({ type: 'num', value: Number.isFinite(parsed) ? parsed : 0, offset: index });
      index = end;
      continue;
    }
    if (isOperatorChar(char)) {
      let end = index + 1;
      while (end < content.length && isOperatorChar(content[end]!)) {
        end += 1;
      }
      tokens.push({ type: 'op', value: content.slice(index, end), offset: index });
      index = end;
      continue;
    }
    index += 1;
  }
  return tokens;
}

function toHexColor(values: number[]): string {
  const channel = (value: number): string => {
    const clamped = Math.max(0, Math.min(1, value));
    return Math.round(clamped * 255).toString(16).padStart(2, '0');
  };
  if (values.length === 1) {
    const grey = channel(values[0]!);
    return `#${grey}${grey}${grey}`;
  }
  if (values.length === 4) {
    const [c, m, y, k] = values as [number, number, number, number];
    return `#${channel(1 - Math.min(1, c + k))}${channel(1 - Math.min(1, m + k))}${channel(1 - Math.min(1, y + k))}`;
  }
  return `#${channel(values[0]!)}${channel(values[1]!)}${channel(values[2]!)}`;
}

/** Paints that can hide an earlier text run, in stream order. */
export function collectPaintRegions(content: string, imageNames: ReadonlySet<string> = new Set()): PaintRegion[] {
  const tokens = tokenizeContent(content);
  const regions: PaintRegion[] = [];
  const ctmStack: Matrix[] = [];
  let ctm: Matrix = IDENTITY;
  let operands: RawToken[] = [];
  let pathRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  let pathPoints: Array<{ x: number; y: number }> = [];
  let color = '#000000';

  const numbers = (): number[] => operands.filter((token) => token.type === 'num').map((token) => token.value as number);

  for (const token of tokens) {
    if (token.type !== 'op') {
      operands.push(token);
      continue;
    }
    const op = token.value as string;
    if (op === 'q') {
      ctmStack.push(ctm);
    } else if (op === 'Q') {
      ctm = ctmStack.pop() ?? IDENTITY;
    } else if (op === 'cm') {
      const values = numbers();
      if (values.length >= 6) {
        const [a, b, c, d, e, f] = values.slice(values.length - 6) as [number, number, number, number, number, number];
        ctm = multiply({ a, b, c, d, e, f }, ctm);
      }
    } else if (op === 're') {
      const values = numbers();
      if (values.length >= 4) {
        const [x, y, w, h] = values.slice(values.length - 4) as [number, number, number, number];
        pathRects.push({ x, y, w, h });
      }
    } else if (op === 'm' || op === 'l') {
      const values = numbers();
      if (values.length >= 2) {
        pathPoints.push({ x: values[values.length - 2]!, y: values[values.length - 1]! });
      }
    } else if (op === 'c' || op === 'v' || op === 'y') {
      const values = numbers();
      if (values.length >= 2) {
        pathPoints.push({ x: values[values.length - 2]!, y: values[values.length - 1]! });
      }
    } else if (op === 'rg' || op === 'sc' || op === 'scn') {
      const values = numbers();
      if (values.length >= 3) {
        color = toHexColor([values[0]!, values[1]!, values[2]!]);
      }
    } else if (op === 'g' || op === 'G') {
      const values = numbers();
      if (values.length >= 1) {
        color = toHexColor([values[0]!]);
      }
    } else if (op === 'k') {
      const values = numbers();
      if (values.length >= 4) {
        color = toHexColor([values[0]!, values[1]!, values[2]!, values[3]!]);
      }
    } else if (op === 'f' || op === 'F' || op === 'f*' || op === 'B' || op === 'B*' || op === 'b' || op === 'b*') {
      const corners: Array<{ x: number; y: number }> = [];
      for (const rect of pathRects) {
        corners.push(apply(ctm, rect.x, rect.y), apply(ctm, rect.x + rect.w, rect.y + rect.h));
      }
      for (const point of pathPoints) {
        corners.push(apply(ctm, point.x, point.y));
      }
      if (corners.length > 0) {
        regions.push({
          kind: 'fill',
          x1: Math.min(...corners.map((corner) => corner.x)),
          y1: Math.min(...corners.map((corner) => corner.y)),
          x2: Math.max(...corners.map((corner) => corner.x)),
          y2: Math.max(...corners.map((corner) => corner.y)),
          color,
          offset: token.offset,
        });
      }
      pathRects = [];
      pathPoints = [];
    } else if (op === 'n' || op === 'S' || op === 's') {
      pathRects = [];
      pathPoints = [];
    } else if (op === 'Do') {
      const name = operands.find((operand) => operand.type === 'name');
      if (name && imageNames.has(name.value as string)) {
        const corners = [apply(ctm, 0, 0), apply(ctm, 1, 1)];
        regions.push({
          kind: 'image',
          x1: Math.min(corners[0]!.x, corners[1]!.x),
          y1: Math.min(corners[0]!.y, corners[1]!.y),
          x2: Math.max(corners[0]!.x, corners[1]!.x),
          y2: Math.max(corners[0]!.y, corners[1]!.y),
          offset: token.offset,
        });
      }
    }
    operands = [];
  }

  return regions;
}

function textRuns(content: string): TextRunBox[] {
  const runs: TextRunBox[] = [];
  for (const operator of parsePdfTextOperators(content)) {
    const text = operator.textSegments.join('');
    if (!text.trim()) {
      continue;
    }
    const size = operator.fontSize ?? 12;
    const x = operator.textMatrixX ?? 0;
    const y = operator.textMatrixY ?? 0;
    runs.push({ text, x, y, width: size * 0.5 * text.length, height: size, offset: operator.start });
  }
  return runs;
}

function covers(region: PaintRegion, run: TextRunBox): boolean {
  const cx = run.x + run.width / 2;
  const cy = run.y + run.height / 2;
  return cx >= region.x1 && cx <= region.x2 && cy >= region.y1 && cy <= region.y2;
}

/** Text runs that a later opaque paint draws over. */
export function findCoveredTextRuns(
  content: string,
  options: { imageNames?: ReadonlySet<string> } = {},
): CoveredText[] {
  const runs = textRuns(content);
  const regions = collectPaintRegions(content, options.imageNames ?? new Set());
  const out: CoveredText[] = [];
  const seen = new Set<string>();
  for (const run of runs) {
    for (const region of regions) {
      if (region.offset <= run.offset || !covers(region, run)) {
        continue;
      }
      const key = `${run.text}\u0000${region.kind}\u0000${region.color ?? ''}`;
      if (seen.has(key)) {
        break;
      }
      seen.add(key);
      out.push({
        text: run.text,
        kind: region.kind,
        color: region.color,
        x: run.x,
        y: run.y,
        width: run.width,
        height: run.height,
      });
      break;
    }
  }
  return out;
}
