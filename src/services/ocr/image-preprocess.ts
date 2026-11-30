export type OcrPreprocessProfile = 'balanced' | 'aggressive' | 'none';

const OCR_JPEG_QUALITY = 0.85;

/**
 * Skew search range. Measured on the OCR bench: passport/phone photos of a page are
 * off by 2–7°, and a 6° tilt alone took English CER from 0.9 % to 56 % because
 * Tesseract reads tilted lines as noise. Beyond ~8° the page is usually rotated, not
 * merely skewed, and rotating by that much would confuse the layout more than help.
 */
const SKEW_MAX_ANGLE_DEG = 8;
const SKEW_STEP_DEG = 0.5;
const SKEW_REFINE_STEP_DEG = 0.1;
const SKEW_MIN_APPLY_DEG = 0.4;
const SKEW_ANALYSIS_MAX_SIDE = 900;

async function decodeImage(blob: Blob): Promise<{ width: number; height: number; drawTo: (ctx: any, w: number, h: number) => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return {
      width: bitmap.width,
      height: bitmap.height,
      drawTo: (ctx, w, h) => {
        ctx.drawImage(bitmap, 0, 0, w, h);
        bitmap.close();
      },
    };
  }

  if (typeof document !== 'undefined') {
    const url = URL.createObjectURL(blob);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = document.createElement('img');
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to decode image input'));
        img.src = url;
      });
      return {
        width: image.naturalWidth || image.width,
        height: image.naturalHeight || image.height,
        drawTo: (ctx, w, h) => {
          ctx.drawImage(image, 0, 0, w, h);
        },
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  throw new Error('Image decoding unavailable in this runtime');
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeLuma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function computePercentileCutoffs(histogram: Uint32Array, total: number): { low: number; high: number } {
  if (total <= 0) {
    return { low: 0, high: 255 };
  }
  const lowTarget = total * 0.02;
  const highTarget = total * 0.98;

  let cumulative = 0;
  let low = 0;
  for (let i = 0; i < 256; i += 1) {
    cumulative += histogram[i];
    if (cumulative >= lowTarget) {
      low = i;
      break;
    }
  }

  cumulative = 0;
  let high = 255;
  for (let i = 0; i < 256; i += 1) {
    cumulative += histogram[i];
    if (cumulative >= highTarget) {
      high = i;
      break;
    }
  }

  return { low, high: Math.max(low + 1, high) };
}

/**
 * Otsu's method: split the luma histogram where between-class variance is largest.
 * A fixed 128 threshold fails on grey paper and phone photos with a dark vignette;
 * the adaptive one keeps the text/background split stable across those inputs.
 */
export function computeOtsuThreshold(gray: Uint8ClampedArray): number {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < gray.length; i += 1) {
    histogram[gray[i]] += 1;
  }

  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i += 1) {
    sum += i * histogram[i];
  }

  let sumBackground = 0;
  let weightBackground = 0;
  let bestThreshold = 127;
  let bestVariance = -1;

  for (let threshold = 0; threshold < 256; threshold += 1) {
    weightBackground += histogram[threshold];
    if (weightBackground === 0) {
      continue;
    }
    const weightForeground = total - weightBackground;
    if (weightForeground === 0) {
      break;
    }
    sumBackground += threshold * histogram[threshold];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sum - sumBackground) / weightForeground;
    const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      bestThreshold = threshold;
    }
  }

  // Otsu's optimum sits on the last bin of the darker class, so a two-tone scan of pure
  // black ink on white paper comes back as 0 and `value < threshold` would match nothing.
  // Use the midpoint of the two class means instead; it separates the tones by construction.
  let lowerSum = 0;
  let lowerCount = 0;
  let upperSum = 0;
  let upperCount = 0;
  for (let i = 0; i < gray.length; i += 1) {
    const value = gray[i];
    if (value <= bestThreshold) {
      lowerSum += value;
      lowerCount += 1;
    } else {
      upperSum += value;
      upperCount += 1;
    }
  }
  if (lowerCount === 0 || upperCount === 0) {
    return bestThreshold;
  }
  return Math.round((lowerSum / lowerCount + upperSum / upperCount) / 2);
}

/**
 * Estimates how far a page is rotated and returns the angle to pass to
 * `ctx.rotate()`, in degrees. Positive values turn the content clockwise.
 *
 * The mask is projected onto a set of candidate directions and the angle that makes
 * text rows sharpest wins: for tilted lines the ink spreads over many rows, while a
 * level line sits in one bin. This is the same geometric test the OCR bench uses, so
 * the bench numbers apply to the product code.
 */
export function estimateSkewAngleFromGray(
  gray: Uint8ClampedArray,
  width: number,
  height: number,
  options: { maxAngleDeg?: number; stepDeg?: number } = {},
): number {
  if (width < 8 || height < 8 || gray.length < width * height) {
    return 0;
  }

  const threshold = computeOtsuThreshold(gray);
  const pixelCount = width * height;

  let darkPixels = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    if (gray[i] < threshold) {
      darkPixels += 1;
    }
  }
  // Inverted scans (light text on dark paper) put the ink on the other side.
  const inkIsLight = darkPixels > pixelCount * 0.5;

  const inkX: number[] = [];
  const inkY: number[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const value = gray[row + x];
      const isInk = inkIsLight ? value >= threshold : value < threshold;
      if (isInk) {
        inkX.push(x);
        inkY.push(y);
      }
    }
  }

  const inkCount = inkX.length;
  if (inkCount < pixelCount * 0.0005 || inkCount > pixelCount * 0.6) {
    return 0;
  }

  const score = (angleDeg: number): number => {
    const radians = (angleDeg * Math.PI) / 180;
    const sin = Math.sin(radians);
    const cos = Math.cos(radians);
    const padding = Math.ceil(width * Math.abs(sin)) + 2;
    const bins = new Int32Array(height + padding * 2 + 2);
    const offset = padding + 1;
    for (let i = 0; i < inkCount; i += 1) {
      bins[Math.round(inkX[i] * sin + inkY[i] * cos) + offset] += 1;
    }
    let sum = 0;
    for (let i = 0; i < bins.length; i += 1) {
      sum += bins[i] * bins[i];
    }
    return sum;
  };

  const maxAngle = options.maxAngleDeg ?? SKEW_MAX_ANGLE_DEG;
  const step = options.stepDeg ?? SKEW_STEP_DEG;
  let bestAngle = 0;
  let bestScore = -1;
  for (let angle = -maxAngle; angle <= maxAngle + 1e-6; angle += step) {
    const value = score(angle);
    if (value > bestScore) {
      bestScore = value;
      bestAngle = angle;
    }
  }

  // Coarse 0.5° is enough to find the basin; refine inside it for the final degree.
  const refineStart = bestAngle - step;
  const refineEnd = bestAngle + step;
  const refineStep = Math.min(SKEW_REFINE_STEP_DEG, step);
  for (let angle = refineStart; angle <= refineEnd + 1e-6; angle += refineStep) {
    const value = score(angle);
    if (value > bestScore) {
      bestScore = value;
      bestAngle = angle;
    }
  }

  return bestAngle;
}

function binarizeAdaptive(
  gray: Uint8ClampedArray,
  width: number,
  height: number,
  aggressiveness: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(gray.length);
  const pixelCount = width * height;
  if (pixelCount === 0) {
    return out;
  }

  const maxAdaptivePixels = 10_000_000;
  if (pixelCount > maxAdaptivePixels) {
    let mean = 0;
    for (let i = 0; i < gray.length; i += 1) {
      mean += gray[i];
    }
    mean /= gray.length;
    const threshold = clamp(mean - 6 - aggressiveness * 8, 32, 224);
    for (let i = 0; i < gray.length; i += 1) {
      out[i] = gray[i] < threshold ? 0 : 255;
    }
    return out;
  }

  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    for (let x = 1; x <= width; x += 1) {
      rowSum += gray[(y - 1) * width + (x - 1)];
      integral[y * (width + 1) + x] = integral[(y - 1) * (width + 1) + x] + rowSum;
    }
  }

  const windowRadius = clamp(Math.round(Math.min(width, height) / 48), 8, 26);
  const bias = 0.1 + aggressiveness * 0.045;

  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - windowRadius);
    const y1 = Math.min(height - 1, y + windowRadius);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - windowRadius);
      const x1 = Math.min(width - 1, x + windowRadius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);

      const sum = integral[(y1 + 1) * (width + 1) + (x1 + 1)]
        - integral[y0 * (width + 1) + (x1 + 1)]
        - integral[(y1 + 1) * (width + 1) + x0]
        + integral[y0 * (width + 1) + x0];

      const localMean = sum / area;
      const threshold = localMean * (1 - bias);
      out[y * width + x] = gray[y * width + x] < threshold ? 0 : 255;
    }
  }

  return out;
}

function despeckleBinary(binary: Uint8ClampedArray, width: number, height: number): void {
  if (width < 3 || height < 3) {
    return;
  }
  const copy = new Uint8ClampedArray(binary);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      const value = copy[idx];
      let blackNeighbors = 0;
      for (let yy = -1; yy <= 1; yy += 1) {
        for (let xx = -1; xx <= 1; xx += 1) {
          if (xx === 0 && yy === 0) {
            continue;
          }
          if (copy[(y + yy) * width + (x + xx)] === 0) {
            blackNeighbors += 1;
          }
        }
      }

      if (value === 0 && blackNeighbors <= 1) {
        binary[idx] = 255;
      } else if (value === 255 && blackNeighbors >= 7) {
        binary[idx] = 0;
      }
    }
  }
}

function createCanvas(width: number, height: number): any {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(Math.max(1, width), Math.max(1, height));
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    return canvas;
  }
  return null;
}

function rotatedCanvasSize(width: number, height: number, angleDeg: number): { width: number; height: number } {
  const radians = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    width: Math.max(1, Math.round(width * cos + height * sin)),
    height: Math.max(1, Math.round(width * sin + height * cos)),
  };
}

function measureSkewAngle(source: any, width: number, height: number): number {
  const analysisScale = Math.min(1, SKEW_ANALYSIS_MAX_SIDE / Math.max(width, height));
  const analysisWidth = Math.max(1, Math.round(width * analysisScale));
  const analysisHeight = Math.max(1, Math.round(height * analysisScale));
  const analysis = createCanvas(analysisWidth, analysisHeight);
  const ctx = analysis?.getContext('2d', { willReadFrequently: true }) as any;
  if (!analysis || !ctx) {
    return 0;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, 0, 0, analysisWidth, analysisHeight);

  const data = ctx.getImageData(0, 0, analysisWidth, analysisHeight).data;
  const gray = new Uint8ClampedArray(analysisWidth * analysisHeight);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    gray[p] = computeLuma(data[i], data[i + 1], data[i + 2]);
  }
  return estimateSkewAngleFromGray(gray, analysisWidth, analysisHeight);
}

export async function preprocessImageForOcr(
  blob: Blob,
  profile: OcrPreprocessProfile = 'balanced',
): Promise<Blob> {
  if (profile === 'none') {
    return blob;
  }

  if (!blob.type.startsWith('image/')) {
    return blob;
  }

  const canUseCanvas = typeof OffscreenCanvas !== 'undefined' || typeof document !== 'undefined';
  if (!canUseCanvas) {
    return blob;
  }

  try {
    const decoded = await decodeImage(blob);
    const baseUpscale = decoded.width < 1600 ? 2 : 1;
    const upscale = profile === 'aggressive' ? Math.max(baseUpscale, decoded.width < 2100 ? 2 : 1) : baseUpscale;
    const targetWidth = Math.max(1, Math.round(decoded.width * upscale));
    const targetHeight = Math.max(1, Math.round(decoded.height * upscale));

    const source = createCanvas(decoded.width, decoded.height);
    const sourceContext = source?.getContext('2d') as any;
    if (!source || !sourceContext) {
      return blob;
    }
    // Draw the decoded input once at its native size; the bitmap is closed by drawTo.
    decoded.drawTo(sourceContext, decoded.width, decoded.height);

    const angleDeg = measureSkewAngle(source, decoded.width, decoded.height);
    const shouldRotate = Math.abs(angleDeg) >= SKEW_MIN_APPLY_DEG;
    const outputSize = shouldRotate
      ? rotatedCanvasSize(targetWidth, targetHeight, angleDeg)
      : { width: targetWidth, height: targetHeight };

    const canvas = createCanvas(outputSize.width, outputSize.height);
    const ctx = canvas?.getContext('2d', { willReadFrequently: true }) as any;
    if (!canvas || !ctx) {
      return blob;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = profile === 'aggressive' ? 'high' : 'medium';
    if (shouldRotate) {
      // White fill: the rotated bounding box has corners outside the source, and black
      // corners would look like ink to the binarizer.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outputSize.width, outputSize.height);
      ctx.translate(outputSize.width / 2, outputSize.height / 2);
      ctx.rotate((angleDeg * Math.PI) / 180);
      ctx.drawImage(source, -targetWidth / 2, -targetHeight / 2, targetWidth, targetHeight);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
    }

    const width = outputSize.width;
    const height = outputSize.height;
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const gray = new Uint8ClampedArray(width * height);

    let avgLuma = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const luma = computeLuma(data[i], data[i + 1], data[i + 2]);
      avgLuma += luma;
      gray[p] = luma;
    }
    avgLuma /= Math.max(1, gray.length);

    const isDarkUi = avgLuma < 120;
    if (isDarkUi) {
      for (let i = 0; i < gray.length; i += 1) {
        gray[i] = 255 - gray[i];
      }
    }

    // Build the histogram after inversion: percentiles taken from the original dark pixels would
    // stretch the inverted image with cutoffs from the other end of the range.
    const histogram = new Uint32Array(256);
    for (let i = 0; i < gray.length; i += 1) {
      histogram[gray[i]] += 1;
    }

    // Auto-levels by percentile stretch to improve low-contrast scans. On a page whose
    // ink is only a couple of percent of the pixels the 2nd percentile lands near white
    // (measured 251/255 on a sparse invoice), so stretching between the two upper
    // percentiles painted the paper black and pushed OCR CER to 97.9 %. Only stretch
    // when the darker cutoff is actually dark; otherwise leave the grey levels alone.
    const cutoffs = computePercentileCutoffs(histogram, gray.length);
    const span = cutoffs.high - cutoffs.low;
    if (cutoffs.low <= 200 && span >= 24) {
      const range = Math.max(1, span);
      for (let i = 0; i < gray.length; i += 1) {
        const stretched = ((gray[i] - cutoffs.low) * 255) / range;
        gray[i] = clamp(stretched, 0, 255);
      }
    }

    // Balanced keeps the grey levels: on the OCR bench a hard binarization turned a
    // readable harsh page (10.8 % CER) into 97.9 %, because thin photo strokes and
    // anti-aliasing break apart at the threshold. Only the retry profile, which runs
    // after a first pass already failed, applies the stronger threshold.
    const binary = profile === 'aggressive' ? binarizeAdaptive(gray, width, height, 1) : gray;
    if (profile === 'aggressive') {
      despeckleBinary(binary, width, height);
    }

    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const v = binary[p];
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);

    let outBlob: Blob | null = null;
    if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
      outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: OCR_JPEG_QUALITY });
    } else if ('toBlob' in canvas && typeof (canvas as any).toBlob === 'function') {
      outBlob = await new Promise<Blob | null>((resolve) => (
        (canvas as any).toBlob(resolve, 'image/jpeg', OCR_JPEG_QUALITY)
      ));
    }

    return outBlob ?? blob;
  } catch {
    return blob;
  }
}
