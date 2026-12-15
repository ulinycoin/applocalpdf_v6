import type { WorkerEmbeddedPreviewFont } from '../../../core/types/contracts';

interface RegisteredEmbeddedFont {
  family: string;
  signature: string;
}

const registered = new Map<string, RegisteredEmbeddedFont>();
let sequence = 0;

function fontKey(name: string): string {
  return name.replace(/^[A-Z]{6}\+/u, '').trim().toLowerCase();
}

/**
 * Registers the fonts embedded in the PDF page as FontFace families so the text-edit overlay
 * renders the clicked line with the same face as the page. The pdf.js fallback (Helvetica/Arial)
 * is noticeably heavier than a Light face, which made the edited line look bold.
 */
export async function registerEmbeddedPreviewFonts(fonts: WorkerEmbeddedPreviewFont[] | undefined): Promise<void> {
  if (!fonts || fonts.length === 0 || typeof FontFace === 'undefined' || typeof document === 'undefined') {
    return;
  }
  await Promise.all(fonts.map(async (font) => {
    const key = fontKey(font.name);
    if (!key || !font.dataBase64) {
      return;
    }
    const signature = `${font.mimetype}|${font.fontWeight}|${font.fontStyle}|${font.dataBase64.length}|${font.dataBase64.slice(0, 64)}`;
    if (registered.get(key)?.signature === signature) {
      return;
    }
    const family = `localpdf-embedded-${++sequence}`;
    try {
      const face = new FontFace(family, `url(data:${font.mimetype};base64,${font.dataBase64})`, {
        weight: font.fontWeight,
        style: font.fontStyle,
      });
      await face.load();
      document.fonts.add(face);
      registered.set(key, { family, signature });
    } catch {
      // Unsupported font format: the preview keeps its CSS fallback family.
    }
  }));
}

export function embeddedPreviewFontFamily(sourceFontName?: string | null): string | undefined {
  if (!sourceFontName) {
    return undefined;
  }
  return registered.get(fontKey(sourceFontName))?.family;
}
