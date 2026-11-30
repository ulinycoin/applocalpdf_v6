#!/usr/bin/env python3
"""OCR quality bench for LocalPDF (CER/WER against a known text layer).

Why this exists: the product ships OCR, but nobody ever measured how many
characters it loses. Every change to the OCR pipeline (PSM per document type,
deskew, language choice) is judged here, not by taste.

Ground truth is never a human transcription of a photo — it is the text layer of
a digital PDF (exact) or text we authored ourselves (de/ja seeds below). Photos
are only a sanity check; they cannot produce a number.

Usage:
    python3 scripts/ocr-cer-bench.py                 # all variants, all docs
    python3 scripts/ocr-cer-bench.py --variant clean # single variant
    python3 scripts/ocr-cer-bench.py --json out.json

Output: one line per (document, variant, language, psm) plus an aggregate table.
Nothing is written inside the repo except .tmp/ocr-bench/.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import fitz  # PyMuPDF
from PIL import Image, ImageFilter

REPO = Path(__file__).resolve().parent.parent
WORK = REPO / ".tmp" / "ocr-bench"
TESSDATA = WORK / "tessdata"
RENDER_DPI = 200
PSM_DEFAULT = 6  # product default since the segmentation fix (was Tesseract 3)

# ---------------------------------------------------------------- tessdata


def prepare_tessdata(languages: list[str]) -> None:
    """Stage traineddata from node_modules (offline, no CDN) for the CLI."""
    TESSDATA.mkdir(parents=True, exist_ok=True)
    for lang in languages:
        target = TESSDATA / f"{lang}.traineddata"
        if target.exists():
            continue
        pkg = REPO / "node_modules" / "@tesseract.js-data" / lang / "4.0.0_best_int" / f"{lang}.traineddata.gz"
        if not pkg.exists():
            raise SystemExit(f"missing traineddata for {lang}: {pkg}")
        with gzip.open(pkg, "rb") as src, open(target, "wb") as dst:
            shutil.copyfileobj(src, dst)


# ---------------------------------------------------------------- corpus

# Real digital PDFs: layout comes from a file that ships with the repo, the text
# layer is the ground truth. Page 1 only — these fixtures are single page.
REAL_DOCS = [
    ("two-column-article.pdf", "eng"),
    ("multi-line-paragraph.pdf", "eng"),
    ("international-invoice.pdf", "eng"),
    ("multi-page-invoice.pdf", "eng"),
    ("cff-pingfang-ja.pdf", "jpn"),
]

# No German/French fixture exists in the repo, so de/fr/ja pages are built from
# our own shipped copy (website/src/data/tools_*.ts). Layout is synthetic
# (paragraphs), which the report states — the point is the text, not typography.
# (language, source file, document id). French has no shipped content at all —
# website/src/data has tools_de.ts, tools_ja.ts and zh, no tools_fr.ts — so there
# is nothing to evaluate for fr and nothing on the site that would rank for it.
SYNTH_SEEDS = [
    ("deu", REPO / "website" / "src" / "data" / "tools_de.ts", "synthetic-deu"),
    ("jpn", REPO / "website" / "src" / "data" / "tools_ja.ts", "synthetic-jpn"),
    ("jpn", REPO / "website" / "dist" / "ja.html", "synthetic-ja-page"),
]


def extract_html_text(path: Path) -> str:
    import html as html_mod

    src = path.read_text(encoding="utf-8")
    src = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", src)
    text = re.sub(r"(?s)<[^>]+>", " ", src)
    return re.sub(r"\s+", " ", html_mod.unescape(text)).strip()


def extract_quoted_strings(path: Path, language: str) -> str:
    """Only the human-readable tool names and descriptions.

    Grabbing every quoted literal pulled TypeScript syntax into the ground truth
    ("export const CATEGORIES_DE…"), which the renderer never drew and OCR could
    never match — a fake 12% error rate that was a harness bug, not an OCR bug.
    """
    src = path.read_text(encoding="utf-8")
    values = re.findall(r"(?:name|desc):\s*'([^']{3,})'", src)
    values += re.findall(r'(?:name|desc):\s*"([^"]{3,})"', src)
    parts = [v.strip() for v in values if v.strip()]
    if not parts:
        raise SystemExit(f"no name/desc strings in {path}")
    text = " ".join(v if v.endswith((".", "!", "?", "。")) else v + "." for v in parts)
    return text


def build_synthetic_pdf(language: str, text: str, out: Path) -> str:
    """Lay text out on A4 pages at 11pt; return the exact ground-truth text."""
    doc = fitz.open()
    margin, width, height = 56, 595, 842
    fontname = "japan" if language == "jpn" else "helv"
    size = 11
    chars_per_line = 78 if language != "jpn" else 44
    # crude but deterministic wrapping: the rendered file and the returned
    # ground truth come from the same list of lines
    words = text.split(" ") if language != "jpn" else list(text)
    line, lines = "", []
    for w in words:
        candidate = f"{line} {w}".strip() if language != "jpn" else line + w
        if len(candidate) > chars_per_line:
            if line:
                lines.append(line)
            line = w if language != "jpn" else w
        else:
            line = candidate
    if line:
        lines.append(line)

    page, y = None, height
    rendered_lines: list[str] = []
    for ln in lines:
        if page is None or y > height - margin:
            page = doc.new_page(width=width, height=height)
            y = margin + size
        page.insert_text((margin, y), ln, fontname=fontname, fontsize=size)
        rendered_lines.append(ln)
        y += size * 1.45
    out.parent.mkdir(parents=True, exist_ok=True)
    doc.save(out)
    doc.close()
    return "\n".join(rendered_lines)


def corpus(variant_languages: list[str]) -> list[dict]:
    """[{id, lang, pdf, truth}] — one entry per document (all pages joined)."""
    items: list[dict] = []
    for name, lang in REAL_DOCS:
        if lang not in variant_languages:
            continue
        pdf = next((p for p in REPO.glob(f"test/fixtures/pdfs/*/{name}")), None)
        if pdf is None:
            print(f"  ! fixture not found: {name}", file=sys.stderr)
            continue
        doc = fitz.open(pdf)
        truth = "\n".join(page.get_text() for page in doc)
        doc.close()
        items.append({"id": pdf.stem, "lang": lang, "pdf": str(pdf), "truth": truth, "kind": "real"})

    for lang, seed, doc_id in SYNTH_SEEDS:
        if lang not in variant_languages:
            continue
        if seed.suffix == ".html":
            text = extract_html_text(seed)
        else:
            text = extract_quoted_strings(seed, lang)
        out = WORK / "corpus" / f"{doc_id}.pdf"
        truth = build_synthetic_pdf(lang, text, out)
        items.append({"id": doc_id, "lang": lang, "pdf": str(out), "truth": truth, "kind": "synthetic"})
    return items


# ---------------------------------------------------------------- images

VARIANTS = {
    # name: (rotate_deg, target_width, jpeg_quality, blur_radius)
    "clean": (0.0, None, None, 0.0),
    "photo": (2.5, 1200, 45, 0.0),
    "harsh": (6.0, 900, 30, 1.0),
}


def render_pages(pdf: str, out_dir: Path) -> list[Image.Image]:
    out_dir.mkdir(parents=True, exist_ok=True)
    doc = fitz.open(pdf)
    images = []
    for i, page in enumerate(doc):
        pix = page.get_pixmap(dpi=RENDER_DPI)
        png = out_dir / f"page-{i}.png"
        pix.save(png)
        images.append(Image.open(png).convert("RGB"))
    doc.close()
    return images


def degrade(image: Image.Image, variant: str, out: Path) -> Path:
    rotate, width, quality, blur = VARIANTS[variant]
    out.parent.mkdir(parents=True, exist_ok=True)
    img = image
    if rotate:
        img = img.rotate(rotate, expand=True, resample=Image.BICUBIC, fillcolor=(255, 255, 255))
    if width and img.width > width:
        ratio = width / img.width
        img = img.resize((width, max(1, int(img.height * ratio))), Image.LANCZOS)
    if blur:
        img = img.filter(ImageFilter.GaussianBlur(blur))
    if quality:
        out = out.with_suffix(".jpg")
        img.save(out, "JPEG", quality=quality)
    else:
        out = out.with_suffix(".png")
        img.save(out)
    return out



# ---------------------------------------------------------------- preprocessing

def _otsu_threshold(arr: np.ndarray) -> int:
    hist = np.bincount(arr.ravel(), minlength=256).astype(np.float64)
    total = hist.sum()
    if total == 0:
        return 127
    sum_all = float((np.arange(256) * hist).sum())
    sum_b = 0.0
    weight_b = 0.0
    best_t, best_var = 127, -1.0
    for t in range(256):
        weight_b += hist[t]
        if weight_b == 0:
            continue
        weight_f = total - weight_b
        if weight_f == 0:
            break
        sum_b += t * hist[t]
        mean_b = sum_b / weight_b
        mean_f = (sum_all - sum_b) / weight_f
        var = weight_b * weight_f * (mean_b - mean_f) ** 2
        if var > best_var:
            best_var, best_t = var, t
    return int(best_t)


def _ink_mask(img: Image.Image, max_side: int) -> np.ndarray:
    g = img.convert("L")
    if max(g.size) > max_side:
        scale = max_side / max(g.size)
        g = g.resize((max(1, int(g.width * scale)), max(1, int(g.height * scale))), Image.LANCZOS)
    arr = np.asarray(g, dtype=np.uint8)
    return arr < _otsu_threshold(arr)


def estimate_skew_deg(img: Image.Image, max_angle: float = 8.0, step: float = 0.5) -> float:
    """Angle (degrees, PIL convention) that straightens the text, via projection sharpness."""
    mask = _ink_mask(img, 800)
    canvas = Image.fromarray((mask * 255).astype(np.uint8))
    best_a, best_score = 0.0, -1.0
    for a in np.arange(-max_angle, max_angle + 1e-9, step):
        rot = canvas.rotate(float(a), resample=Image.BILINEAR, fillcolor=0, expand=False)
        rows = (np.asarray(rot) > 127).sum(axis=1).astype(np.float64)
        score = float((rows * rows).sum())
        if score > best_score:
            best_score, best_a = score, float(a)
    # refine around the coarse winner
    for a in np.arange(best_a - step, best_a + step + 1e-9, step / 5):
        rot = canvas.rotate(float(a), resample=Image.BILINEAR, fillcolor=0, expand=False)
        rows = (np.asarray(rot) > 127).sum(axis=1).astype(np.float64)
        score = float((rows * rows).sum())
        if score > best_score:
            best_score, best_a = score, float(a)
    return best_a


def deskew(img: Image.Image, min_angle: float = 0.4) -> tuple[Image.Image, float]:
    angle = estimate_skew_deg(img)
    if abs(angle) < min_angle:
        return img, 0.0
    return img.rotate(angle, expand=True, resample=Image.BICUBIC, fillcolor=(255, 255, 255)), angle


def median_line_height(img: Image.Image) -> float | None:
    mask = _ink_mask(img, 1600)
    rows = mask.sum(axis=1)
    if rows.max() == 0:
        return None
    threshold = max(2, int(0.01 * mask.shape[1]))
    heights: list[int] = []
    start: int | None = None
    for i, on in enumerate(rows > threshold):
        if on and start is None:
            start = i
        elif not on and start is not None:
            h = i - start
            if 4 <= h <= 0.35 * mask.shape[0]:
                heights.append(h)
            start = None
    if start is not None:
        heights.append(len(rows) - start)
    return float(np.median(heights)) if heights else None


def normalize_size(img: Image.Image, target_line: float = 30.0) -> tuple[Image.Image, float]:
    """Upscale so the median text-line height is near Tesseract's comfort zone."""
    h = median_line_height(img)
    if not h:
        return img, 1.0
    factor = max(1.0, min(3.0, target_line / h))
    if factor <= 1.05:
        return img, 1.0
    return img.resize((int(img.width * factor), int(img.height * factor)), Image.LANCZOS), factor


def preprocess(image_path: Path, out_dir: Path, do_deskew: bool, do_normalize: bool, target_line: float = 30.0) -> tuple[Path, float, float]:
    img = Image.open(image_path).convert("RGB")
    angle = 0.0
    factor = 1.0
    if do_deskew:
        img, angle = deskew(img)
    if do_normalize:
        img, factor = normalize_size(img, target_line=target_line)
    if not do_deskew and not do_normalize:
        return image_path, 0.0, 1.0
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / (image_path.stem + ".png")
    img.save(out)
    return out, angle, factor

# ---------------------------------------------------------------- OCR + metrics


def normalize(text: str, lang: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = text.replace("\u00ad", "")
    # join hard-wrapped words: "informa-\ntion" -> "information"
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)
    if lang == "jpn":
        text = re.sub(r"\s+", "", text)  # Japanese has no word spaces
    else:
        text = re.sub(r"\s+", " ", text)
    return text.strip()


def run_tesseract(image: Path, lang: str, psm: int) -> str:
    env = dict(os.environ, TESSDATA_PREFIX=str(TESSDATA))
    cmd = ["tesseract", str(image), "stdout", "-l", lang, "--psm", str(psm)]
    res = subprocess.run(cmd, capture_output=True, text=True, env=env)
    if res.returncode != 0:
        raise RuntimeError(f"tesseract failed: {res.stderr.strip()[:200]}")
    return res.stdout


def levenshtein(a, b) -> int:
    """Exact edit distance, Myers bit-parallel (1999) over arbitrary-precision ints.

    A row-wise numpy DP is wrong here: `cur[:-1] + 1` reads cells of the current
    row that are not computed yet, which silently produced negative distances.
    Bit-parallel is exact and runs in O(len(a) * len(b)/word) with no aliasing.
    """
    if len(a) < len(b):
        a, b = b, a
    m = len(b)
    if m == 0:
        return len(a)
    peq: dict = {}
    for i, ch in enumerate(b):
        peq[ch] = peq.get(ch, 0) | (1 << i)
    pv = (1 << m) - 1
    mv = 0
    score = m
    last = 1 << (m - 1)
    for ch in a:
        eq = peq.get(ch, 0)
        xv = eq | mv
        xh = (((eq & pv) + pv) ^ pv) | eq
        ph = mv | ~(xh | pv)
        mh = pv & xh
        if ph & last:
            score += 1
        elif mh & last:
            score -= 1
        ph = (ph << 1) | 1
        mh = (mh << 1) & ((1 << m) - 1)
        pv = (mh | ~(xv | ph)) & ((1 << m) - 1)
        mv = ph & xv
    return score


def edit_distance(ref: str, hyp: str, cap: int = 4000) -> tuple[int, int]:
    """Character edit distance; inputs truncated to `cap` chars to stay fast."""
    a, b = ref[:cap], hyp[:cap]
    if not a:
        return len(b), len(b)
    return levenshtein(a, b), max(len(a), len(b))


def wer(ref: str, hyp: str) -> float:
    r, h = ref.split(), hyp.split()
    if not r:
        return 1.0 if h else 0.0
    vocab = {w: i for i, w in enumerate(sorted(set(r) | set(h)))}
    return levenshtein([vocab[w] for w in r], [vocab[w] for w in h]) / len(r)


# ---------------------------------------------------------------- main


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--variant", action="append", help="clean|photo|harsh (default: all)")
    ap.add_argument("--lang", action="append", help="eng|deu|jpn (default: all in corpus)")
    ap.add_argument("--psm", type=int, action="append", help=f"PSM to test (default: {PSM_DEFAULT})")
    ap.add_argument("--deskew", action="store_true", help="estimate and remove rotation before OCR")
    ap.add_argument("--normalize-size", action="store_true", help="upscale small text to a target line height")
    ap.add_argument("--target-line", type=float, default=30.0, help="target median line height in px (default: 30)")
    ap.add_argument("--json", default=str(WORK / "results.json"))
    args = ap.parse_args()

    variants = args.variant or list(VARIANTS)
    langs = args.lang or ["eng", "deu", "jpn"]
    psms = args.psm or [PSM_DEFAULT]

    prepare_tessdata(langs)
    docs = corpus(langs)
    if not docs:
        raise SystemExit("empty corpus")

    rows: list[dict] = []
    for doc in docs:
        pages = render_pages(doc["pdf"], WORK / "rendered" / doc["id"])
        for variant in variants:
            imgs = [degrade(p, variant, WORK / "degraded" / doc["id"] / f"p{i}") for i, p in enumerate(pages)]
            for psm in psms:
                prepared = [preprocess(p, WORK / "pre" / doc["id"] / f"{variant}-p{i}", args.deskew, args.normalize_size, args.target_line)[0] for i, p in enumerate(imgs)]
                texts = [run_tesseract(img, doc["lang"], psm) for img in prepared]
                hyp = normalize("\n".join(texts), doc["lang"])
                ref = normalize(doc["truth"], doc["lang"])
                dist, span = edit_distance(ref, hyp)
                row = {
                    "doc": doc["id"],
                    "kind": doc["kind"],
                    "lang": doc["lang"],
                    "variant": variant,
                    "psm": psm,
                    "pages": len(imgs),
                    "cer": round(dist / span, 4) if span else None,
                    # Japanese has no word spaces: word error rate is meaningless there.
                    "wer": None if doc["lang"] == "jpn" else round(wer(ref, hyp), 4),
                    "ref_chars": len(ref),
                }
                rows.append(row)
                w = "   n/a " if row["wer"] is None else f"{row['wer']*100:5.1f}%"
                print(
                    f"{row['doc']:34s} {row['lang']:4s} {variant:6s} psm{psm} "
                    f"CER {row['cer']*100:5.2f}%  WER {w}  ({row['pages']}p, {row['ref_chars']} chars)"
                )

    print("\n--- aggregate (CER, %) ---")
    print(f"{'lang':5s} {'variant':7s} {'psm':4s} {'docs':5s} {'mean CER':>9s} {'median':>8s}")
    keys = sorted({(r["lang"], r["variant"], r["psm"]) for r in rows})
    for lang, variant, psm in keys:
        subset = [r["cer"] for r in rows if (r["lang"], r["variant"], r["psm"]) == (lang, variant, psm) and r["cer"] is not None]
        if not subset:
            continue
        print(
            f"{lang:5s} {variant:7s} {psm:<4d} {len(subset):<5d} "
            f"{np.mean(subset)*100:8.2f}% {np.median(subset)*100:7.2f}%"
        )

    Path(args.json).parent.mkdir(parents=True, exist_ok=True)
    Path(args.json).write_text(json.dumps(rows, indent=1), encoding="utf-8")
    print(f"\nJSON: {args.json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
