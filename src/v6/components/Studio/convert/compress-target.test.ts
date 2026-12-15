import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPRESS_TARGET_PRESETS,
  parseCompressTargetKb,
  targetBytesFromMb,
  targetBytesFromSettings,
} from './compress-target';

test('an empty field means "no target"', () => {
  assert.equal(targetBytesFromMb(''), undefined);
  assert.equal(targetBytesFromMb('   '), undefined);
});

test('megabytes are parsed, including a comma decimal', () => {
  assert.equal(targetBytesFromMb('10'), 10 * 1024 * 1024);
  assert.equal(targetBytesFromMb('0.5'), 512 * 1024);
  assert.equal(targetBytesFromMb('1,5'), Math.round(1.5 * 1024 * 1024));
});

test('garbage and non-positive values are ignored instead of gating the run', () => {
  assert.equal(targetBytesFromMb('abc'), undefined);
  assert.equal(targetBytesFromMb('0'), undefined);
  assert.equal(targetBytesFromMb('-3'), undefined);
});

test('a preset target wins over the MB field and maps to exact KB bytes', () => {
  assert.equal(
    targetBytesFromSettings({ targetMb: '5', targetPresetKb: 200 }),
    200 * 1024,
  );
  assert.equal(
    targetBytesFromSettings({ targetMb: '', targetPresetKb: 1024 }),
    1024 * 1024,
  );
  assert.deepEqual(
    COMPRESS_TARGET_PRESETS.map((preset) => preset.kb),
    [200, 500, 1024],
  );
});

test('without a preset the MB field stays the custom target', () => {
  assert.equal(
    targetBytesFromSettings({ targetMb: '0.1', targetPresetKb: null }),
    Math.round(0.1 * 1024 * 1024),
  );
  assert.equal(targetBytesFromSettings({ targetMb: '', targetPresetKb: null }), undefined);
});

test('deep-link target is read in KB and invalid values are ignored', () => {
  assert.equal(parseCompressTargetKb('200'), 200);
  assert.equal(parseCompressTargetKb('1024'), 1024);
  assert.equal(parseCompressTargetKb(null), null);
  assert.equal(parseCompressTargetKb(''), null);
  assert.equal(parseCompressTargetKb('0'), null);
  assert.equal(parseCompressTargetKb('-100'), null);
  assert.equal(parseCompressTargetKb('abc'), null);
});
