/* Seamless Web Audio BGM looper for BLAST! — Showdown on Ring-9.
 * Uses sample-accurate AudioBufferSourceNode loopStart/loopEnd with baked
 * equal-power crossfades and automatic MP3 encoder-delay alignment.
 * Falls back cleanly to HTML <audio loop> if Web Audio / fetch is unavailable.
 */
(function (root) {
  "use strict";

  const BGM_TRACKS = {
    lobby: {
      url: "./assets/audio/bgm_ring9_lobby.mp3",
      loopStart: 2.117687,
      loopEnd: 23.935896,
      xfade: 0.04,
      refFirstActive: 0.039433,
    },
    standoff: {
      url: "./assets/audio/bgm_ring9_standoff.mp3",
      loopStart: 7.769728,
      loopEnd: 25.547551,
      xfade: 0.03,
      refFirstActive: 0.030068,
    },
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  /**
   * Computes sample-accurate loop bounds aligned to decoder-specific MP3 leading padding.
   * `channels` is an array of Float32Array (one per audio channel).
   */
  function computeLoopBounds(channels, sampleRate, spec) {
    const numFrames = channels && channels[0] ? channels[0].length : 0;
    const chCount = channels ? channels.length : 0;
    if (numFrames <= 0 || chCount <= 0 || sampleRate <= 0) {
      return { startIdx: 0, endIdx: 0, xfadeSamples: 0, loopStart: 0, loopEnd: 0, offsetSec: 0 };
    }

    // Detect leading encoder padding by finding first active mono sample.
    let firstActive = 0;
    const threshold = 0.003;
    const scanLimit = Math.min(numFrames, Math.round(sampleRate * 1.0));
    while (firstActive < scanLimit) {
      let sum = 0;
      for (let c = 0; c < chCount; c++) sum += channels[c][firstActive];
      if (Math.abs(sum / chCount) >= threshold) break;
      firstActive += 1;
    }

    const actualFirstSec = firstActive / sampleRate;
    const rawOffset = typeof spec.refFirstActive === "number" ? actualFirstSec - spec.refFirstActive : 0;
    const offsetSec = firstActive < scanLimit ? clamp(rawOffset, -0.08, 0.08) : 0;

    let xfadeSamples = Math.max(0, Math.round((spec.xfade || 0) * sampleRate));
    let startIdx = Math.round((spec.loopStart + offsetSec) * sampleRate);
    let endIdx = Math.round((spec.loopEnd + offsetSec) * sampleRate);

    // Safely clamp bounds so indices never go out of range on tiny/unexpected buffers.
    endIdx = clamp(endIdx, 0, numFrames);
    startIdx = clamp(startIdx, 0, Math.max(0, endIdx - 1));
    if (startIdx < xfadeSamples) {
      xfadeSamples = startIdx;
    }
    if (endIdx - startIdx <= xfadeSamples) {
      xfadeSamples = Math.max(0, Math.floor((endIdx - startIdx) / 2));
    }

    return {
      startIdx,
      endIdx,
      xfadeSamples,
      loopStart: startIdx / sampleRate,
      loopEnd: endIdx / sampleRate,
      offsetSec,
    };
  }

  /**
   * Bakes an equal-power crossfade into [endIdx - xfadeSamples .. endIdx - 1]
   * blending smoothly into [startIdx - xfadeSamples .. startIdx - 1].
   * Preserves exact beat period (endIdx - startIdx) with zero drift.
   */
  function bakeLoopCrossfade(channels, startIdx, endIdx, xfadeSamples) {
    if (!channels || !channels.length || xfadeSamples <= 0) return channels;
    if (endIdx - startIdx <= xfadeSamples) return channels;
    if (startIdx < xfadeSamples || endIdx > channels[0].length) return channels;

    const srcBase = startIdx - xfadeSamples;
    const dstBase = endIdx - xfadeSamples;
    const halfPi = Math.PI * 0.5;

    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];
      for (let i = 0; i < xfadeSamples; i++) {
        const t = (i + 0.5) / xfadeSamples;
        const gOut = Math.cos(t * halfPi);
        const gIn = Math.sin(t * halfPi);
        ch[dstBase + i] = ch[dstBase + i] * gOut + ch[srcBase + i] * gIn;
      }
    }
    return channels;
  }

  function createBgmPlayer({ tracks = BGM_TRACKS, volume = 0.32 } = {}) {
    const AudioCtx = root.AudioContext || root.webkitAudioContext || null;
    let ctx = null;
    let masterGain = null;
    let unlocked = false;
    let muted = false;
    let desiredKey = "lobby";
    let activeKey = null;
    let activeSource = null;
    let activeGain = null;
    let playToken = 0;
    let usingFallback = !AudioCtx;
    let suspendTimer = null;

    const cache = new Map(); // key -> Promise<{ buffer, loopStart, loopEnd }>
    const fallbackEls = new Map(); // key -> HTMLAudioElement

    function ensureFallback(key) {
      if (fallbackEls.has(key)) return fallbackEls.get(key);
      const spec = tracks[key];
      const el = new Audio(spec.url);
      el.loop = true;
      el.volume = volume;
      fallbackEls.set(key, el);
      return el;
    }

    function syncFallback() {
      for (const [k, el] of fallbackEls.entries()) {
        if (!unlocked || muted || k !== desiredKey) el.pause();
      }
      if (!unlocked || muted || !tracks[desiredKey]) return;
      const el = ensureFallback(desiredKey);
      el.volume = volume;
      if (el.paused) el.play().catch(() => {});
    }

    function ensureContext() {
      if (!AudioCtx || usingFallback) return null;
      if (!ctx) {
        try {
          ctx = new AudioCtx();
          masterGain = ctx.createGain();
          masterGain.gain.value = muted ? 0 : volume;
          masterGain.connect(ctx.destination);
        } catch {
          usingFallback = true;
          return null;
        }
      }
      return ctx;
    }

    function loadTrack(key) {
      if (cache.has(key)) return cache.get(key);
      const spec = tracks[key];
      const c = ensureContext();
      if (!spec || !c) return Promise.reject(new Error("Audio unavailable"));
      const p = fetch(spec.url)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((buf) => c.decodeAudioData(buf))
        .then((audioBuffer) => {
          const channels = [];
          for (let i = 0; i < audioBuffer.numberOfChannels; i++) {
            channels.push(audioBuffer.getChannelData(i));
          }
          const bounds = computeLoopBounds(channels, audioBuffer.sampleRate, spec);
          bakeLoopCrossfade(channels, bounds.startIdx, bounds.endIdx, bounds.xfadeSamples);
          return { buffer: audioBuffer, loopStart: bounds.loopStart, loopEnd: bounds.loopEnd };
        })
        .catch((err) => {
          cache.delete(key);
          throw err;
        });
      cache.set(key, p);
      return p;
    }

    function fadeOutActive(durationSec = 0.4) {
      const oldSrc = activeSource;
      const oldGain = activeGain;
      activeSource = null;
      activeGain = null;
      activeKey = null;
      if (!oldSrc || !oldGain || !ctx) return;
      try {
        const now = ctx.currentTime;
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(oldGain.gain.value, now);
        oldGain.gain.linearRampToValueAtTime(0, now + durationSec);
        oldSrc.stop(now + durationSec + 0.05);
      } catch {
        try {
          oldSrc.stop();
        } catch {
          /* already stopped */
        }
      }
    }

    function ensurePlayingDesired() {
      if (!unlocked || muted) return;
      if (usingFallback) {
        syncFallback();
        return;
      }
      const c = ensureContext();
      if (!c) {
        syncFallback();
        return;
      }
      if (activeKey === desiredKey && activeSource) {
        return; // Idempotent: never restart mid-loop on view updates.
      }
      const key = desiredKey;
      if (!tracks[key]) return;
      const token = ++playToken;

      loadTrack(key)
        .then((prepared) => {
          if (token !== playToken || !unlocked || muted || desiredKey !== key || usingFallback) return;
          if (activeKey === key && activeSource) return;

          const now = c.currentTime;
          const hadPrevious = !!activeSource;
          if (hadPrevious) fadeOutActive(0.4);

          const src = c.createBufferSource();
          src.buffer = prepared.buffer;
          src.loop = true;
          src.loopStart = prepared.loopStart;
          src.loopEnd = prepared.loopEnd;

          const g = c.createGain();
          const fadeIn = hadPrevious ? 0.25 : 0.15;
          g.gain.setValueAtTime(0, now);
          g.gain.linearRampToValueAtTime(1, now + fadeIn);

          src.connect(g);
          g.connect(masterGain);
          src.start(0, 0);

          activeKey = key;
          activeSource = src;
          activeGain = g;
        })
        .catch(() => {
          if (token !== playToken) return;
          usingFallback = true;
          syncFallback();
        });
    }

    function unlock() {
      unlocked = true;
      if (usingFallback) {
        syncFallback();
        return;
      }
      const c = ensureContext();
      if (c && c.state === "suspended" && !muted) {
        c.resume().catch(() => {});
      }
      ensurePlayingDesired();
    }

    function setTrack(key) {
      if (!tracks[key]) return;
      desiredKey = key;
      if (!unlocked || muted) return;
      if (usingFallback) {
        syncFallback();
        return;
      }
      if (activeKey === key && activeSource) return;
      ensurePlayingDesired();
    }

    function setMuted(nextMuted) {
      muted = !!nextMuted;
      if (suspendTimer) {
        clearTimeout(suspendTimer);
        suspendTimer = null;
      }
      if (usingFallback) {
        syncFallback();
        return;
      }
      if (!ctx || !masterGain) {
        if (!muted && unlocked) ensurePlayingDesired();
        return;
      }
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      if (muted) {
        masterGain.gain.linearRampToValueAtTime(0, now + 0.12);
        suspendTimer = setTimeout(() => {
          suspendTimer = null;
          if (muted && ctx && ctx.state === "running") {
            ctx.suspend().catch(() => {});
          }
        }, 150);
      } else {
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        masterGain.gain.linearRampToValueAtTime(volume, now + 0.12);
        if (unlocked) ensurePlayingDesired();
      }
    }

    return { unlock, setTrack, setMuted };
  }

  const api = { BGM_TRACKS, computeLoopBounds, bakeLoopCrossfade, createBgmPlayer };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BlastAudio = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
