'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { BGM_TRACKS, computeLoopBounds, bakeLoopCrossfade } = require('../docs/audio.js');

function makeSilentBuffer(frames, activeAt) {
  const ch = new Float32Array(frames);
  if (activeAt < frames) ch[activeAt] = 0.5;
  return ch;
}

test('computeLoopBounds preserves exact loop duration across ±25ms MP3 decoder padding shifts', () => {
  const sr = 44100;
  const totalFrames = Math.round(30.772 * sr);

  for (const [name, spec] of Object.entries(BGM_TRACKS)) {
    const baseLen = spec.loopEnd - spec.loopStart;
    const baseActive = Math.round(spec.refFirstActive * sr);

    const b0 = computeLoopBounds([makeSilentBuffer(totalFrames, baseActive)], sr, spec);
    const bPlus = computeLoopBounds([makeSilentBuffer(totalFrames, baseActive + Math.round(0.025 * sr))], sr, spec);
    const bMinus = computeLoopBounds([makeSilentBuffer(totalFrames, Math.max(0, baseActive - Math.round(0.025 * sr)))], sr, spec);

    assert.ok(Math.abs((b0.loopEnd - b0.loopStart) - baseLen) < 0.0001, `${name} base duration`);
    assert.ok(Math.abs((bPlus.loopEnd - bPlus.loopStart) - baseLen) < 0.0001, `${name} +25ms duration`);
    assert.ok(Math.abs((bMinus.loopEnd - bMinus.loopStart) - baseLen) < 0.0001, `${name} -25ms duration`);

    assert.ok(Math.abs((bPlus.loopStart - b0.loopStart) - 0.025) < 0.0002, `${name} +25ms start shift`);
    assert.ok(Math.abs((bMinus.loopStart - b0.loopStart) + 0.025) < 0.0002, `${name} -25ms start shift`);
    assert.ok(Math.abs((bPlus.loopEnd - b0.loopEnd) - 0.025) < 0.0002, `${name} +25ms end shift`);
    assert.ok(Math.abs((bMinus.loopEnd - b0.loopEnd) + 0.025) < 0.0002, `${name} -25ms end shift`);
  }

  // Exact verified lengths from waveform analysis
  const lobbyLen = BGM_TRACKS.lobby.loopEnd - BGM_TRACKS.lobby.loopStart;
  const standoffLen = BGM_TRACKS.standoff.loopEnd - BGM_TRACKS.standoff.loopStart;
  assert.ok(Math.abs(lobbyLen - 21.818209) < 1e-6);
  assert.ok(Math.abs(standoffLen - 17.777823) < 1e-6);
});

test('bakeLoopCrossfade produces seamless equal-power transition continuity', () => {
  const sr = 44100;
  const freq1 = 220;
  const freq2 = 330;
  const periodSamples = Math.round(sr * 1.0); // exact integer number of cycles for both 220Hz and 330Hz
  const startIdx = Math.round(sr * 0.2);
  const endIdx = startIdx + periodSamples;
  const total = endIdx + Math.round(sr * 0.2);
  const xf = Math.round(sr * 0.04);

  const L = new Float32Array(total);
  const R = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const t = i / sr;
    L[i] = 0.4 * Math.sin(2 * Math.PI * freq1 * t) + 0.2 * Math.sin(2 * Math.PI * freq2 * t);
    R[i] = 0.4 * Math.cos(2 * Math.PI * freq1 * t) + 0.2 * Math.sin(2 * Math.PI * freq2 * t);
  }
  const natStepL = Math.abs(L[startIdx] - L[startIdx - 1]);
  const natStepR = Math.abs(R[startIdx] - R[startIdx - 1]);

  bakeLoopCrossfade([L, R], startIdx, endIdx, xf);

  const seamStepL = Math.abs(L[startIdx] - L[endIdx - 1]);
  const seamStepR = Math.abs(R[startIdx] - R[endIdx - 1]);
  assert.ok(Math.abs(seamStepL - natStepL) < 0.002, `L seam step ${seamStepL} vs natural ${natStepL}`);
  assert.ok(Math.abs(seamStepR - natStepR) < 0.002, `R seam step ${seamStepR} vs natural ${natStepR}`);

  // Also test equal-power midpoint on constant 1.0 channels: cos(pi/4) + sin(pi/4) ~= sqrt(2)
  const cConst = new Float32Array(total).fill(1);
  bakeLoopCrossfade([cConst], startIdx, endIdx, xf);
  const mid = endIdx - xf + Math.floor(xf / 2);
  assert.ok(Math.abs(cConst[mid] - Math.SQRT2) < 0.02, `midpoint gain ${cConst[mid]}`);
});

test('computeLoopBounds safely clamps tiny buffers without out-of-bounds indices', () => {
  const sr = 44100;
  const tiny = new Float32Array(1000).fill(0.1);
  const bounds = computeLoopBounds([tiny], sr, BGM_TRACKS.lobby);
  assert.ok(bounds.startIdx >= 0);
  assert.ok(bounds.endIdx <= tiny.length);
  assert.ok(bounds.startIdx < bounds.endIdx);
  assert.ok(bounds.startIdx >= bounds.xfadeSamples);
  assert.ok(bounds.endIdx - bounds.startIdx > bounds.xfadeSamples);

  // Baking on clamped bounds must not throw or produce NaN
  bakeLoopCrossfade([tiny], bounds.startIdx, bounds.endIdx, bounds.xfadeSamples);
  for (let i = 0; i < tiny.length; i++) assert.ok(Number.isFinite(tiny[i]));

  // Empty buffer guard
  const empty = computeLoopBounds([new Float32Array(0)], sr, BGM_TRACKS.lobby);
  assert.strictEqual(empty.startIdx, 0);
  assert.strictEqual(empty.endIdx, 0);
  assert.strictEqual(empty.xfadeSamples, 0);
});
