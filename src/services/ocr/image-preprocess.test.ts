import assert from 'node:assert/strict';
import test from 'node:test';
import { computeOtsuThreshold, estimateSkewAngleFromGray } from './image-preprocess';

function createStripeImage(
  width: number,
  height: number,
  slopeDeg: number,
  options: { inverted?: boolean; thickness?: number; spacing?: number } = {},
): Uint8ClampedArray {
  const background = options.inverted ? 0 : 255;
  const ink = options.inverted ? 255 : 0;
  const thickness = options.thickness ?? 2;
  const spacing = options.spacing ?? 30;
  const slope = Math.tan((slopeDeg * Math.PI) / 180);
  const gray = new Uint8ClampedArray(width * height).fill(background);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const phase = y - x * slope;
      const wrapped = ((phase % spacing) + spacing) % spacing;
      if (wrapped < thickness) {
        gray[y * width + x] = ink;
      }
    }
  }

  return gray;
}

test('computeOtsuThreshold splits a two-tone image between the tones', () => {
  const gray = new Uint8ClampedArray(100).fill(255);
  for (let i = 0; i < 30; i += 1) {
    gray[i] = 20;
  }
  const threshold = computeOtsuThreshold(gray);
  assert.ok(threshold >= 20 && threshold < 255, `threshold ${threshold} should sit between the tones`);
});

test('estimateSkewAngleFromGray returns zero for level text rows', () => {
  const width = 320;
  const height = 240;
  const gray = createStripeImage(width, height, 0);
  const angle = estimateSkewAngleFromGray(gray, width, height);
  assert.ok(Math.abs(angle) < 0.3, `expected a level page, got ${angle.toFixed(2)}°`);
});

test('estimateSkewAngleFromGray recovers the angle the canvas must rotate by', () => {
  const width = 320;
  const height = 240;
  for (const slopeDeg of [-6, -2.5, 3, 6]) {
    const gray = createStripeImage(width, height, slopeDeg);
    const angle = estimateSkewAngleFromGray(gray, width, height);
    // Lines sloping down to the right (positive slope) are fixed by rotating the other way.
    assert.ok(
      Math.abs(angle + slopeDeg) <= 0.6,
      `expected ${-slopeDeg}°, got ${angle.toFixed(2)}° for slope ${slopeDeg}°`,
    );
  }
});

test('estimateSkewAngleFromGray handles light text on a dark background', () => {
  const width = 320;
  const height = 240;
  const gray = createStripeImage(width, height, 4, { inverted: true });
  const angle = estimateSkewAngleFromGray(gray, width, height);
  assert.ok(Math.abs(angle + 4) <= 0.6, `expected -4°, got ${angle.toFixed(2)}°`);
});

test('estimateSkewAngleFromGray leaves blank and near-blank pages alone', () => {
  const blank = new Uint8ClampedArray(200 * 200).fill(255);
  assert.equal(estimateSkewAngleFromGray(blank, 200, 200), 0);

  const almostBlank = new Uint8ClampedArray(200 * 200).fill(255);
  almostBlank[10 * 200 + 10] = 0;
  assert.equal(estimateSkewAngleFromGray(almostBlank, 200, 200), 0);
});
