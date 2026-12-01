/*
 * Easy Browser Voice Changer — background ambience (rain, café, spaceship…).
 *
 * Every background is synthesized here as a seamless loop, so there are no audio files
 * to download and nothing to license. Loops are generated once per AudioContext the
 * first time you pick them (a fraction of a second) and then simply looped.
 */
(() => {
  'use strict';
  const E = (globalThis.EBVC = globalThis.EBVC || {});
  if (E.makeBackground) return;

  E.BACKGROUNDS = [
    { id: 'none', name: 'None' },
    { id: 'rain', name: 'Rain' },
    { id: 'storm', name: 'Thunderstorm' },
    { id: 'wind', name: 'Wind' },
    { id: 'ocean', name: 'Ocean waves' },
    { id: 'static', name: 'Radio static' },
    { id: 'cafe', name: 'Café chatter' },
    { id: 'spaceship', name: 'Spaceship hum' },
    { id: 'fire', name: 'Campfire' },
    { id: 'underwater', name: 'Underwater' },
  ];

  const rand = Math.random;

  /** State-variable filter (Cytomic). Call set() to retune, run(x) per sample. */
  function svf(freq, q, sr) {
    let a1 = 0, a2 = 0, a3 = 0, k = 1 / q, ic1 = 0, ic2 = 0;
    const f = {
      set(fr, qq = q) {
        const g = Math.tan((Math.PI * Math.max(20, Math.min(fr, sr * 0.45))) / sr);
        k = 1 / qq;
        a1 = 1 / (1 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
      },
      run(x) {
        const v3 = x - ic2;
        const v1 = a1 * ic1 + a2 * v3;
        const v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1;
        ic2 = 2 * v2 - ic2;
        f.lp = v2;
        f.bp = v1;
        f.hp = x - k * v1 - v2;
        return v2;
      },
      lp: 0, bp: 0, hp: 0,
    };
    f.set(freq, q);
    return f;
  }

  function pinkSource() {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    return () => {
      const w = rand() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      return out * 0.11;
    };
  }
  function brownSource() {
    let last = 0;
    return () => {
      last = (last + 0.02 * (rand() * 2 - 1)) / 1.02;
      return last * 3.5;
    };
  }

  /** Short decaying sine "ping" added into data at sample i0. */
  function ping(data, i0, sr, freq, amp, decay, chirp = 0) {
    const n = Math.min(data.length - i0, Math.floor(sr * decay * 6));
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      phase += (2 * Math.PI * (freq + chirp * t)) / sr;
      data[i0 + i] += Math.sin(phase) * amp * Math.exp(-t / decay);
    }
  }
  function click(data, i0, sr, amp, decay) {
    const n = Math.min(data.length - i0, Math.floor(sr * decay * 6));
    for (let i = 0; i < n; i++) data[i0 + i] += (rand() * 2 - 1) * amp * Math.exp(-i / (sr * decay));
  }

  /* One channel of each background, `len` samples (the loop length plus a crossfade tail). */
  const GEN = {
    rain(d, sr) {
      const pink = pinkSource();
      const hp = svf(500, 0.7, sr);
      const lp = svf(7000, 0.7, sr);
      for (let i = 0; i < d.length; i++) {
        hp.run(pink());
        d[i] = lp.run(hp.hp) * 0.9;
      }
      const drops = Math.floor((d.length / sr) * 70);
      for (let n = 0; n < drops; n++) {
        ping(d, Math.floor(rand() * d.length), sr, 1800 + rand() * 4000, 0.04 + rand() * 0.12, 0.002 + rand() * 0.004);
      }
    },
    storm(d, sr) {
      GEN.rain(d, sr);
      const brown = brownSource();
      const lp = svf(120, 0.8, sr);
      const len = d.length / sr;
      const strikes = [len * (0.15 + rand() * 0.1), len * (0.55 + rand() * 0.15)];
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        let env = 0;
        for (const s of strikes) {
          if (t >= s) env += Math.exp(-(t - s) / 1.6) * Math.min(1, (t - s) / 0.08) * (1 + 0.5 * Math.sin(t * 9));
        }
        d[i] += lp.run(brown()) * env * 2.2;
      }
    },
    wind(d, sr) {
      const pink = pinkSource();
      const bp = svf(400, 1.2, sr);
      const p1 = rand() * 6, p2 = rand() * 6;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        if (i % 64 === 0) bp.set(380 + 200 * Math.sin(t * 0.37 + p1) + 90 * Math.sin(t * 1.1 + p2), 1.2 + 0.6 * Math.sin(t * 0.23));
        const gust = 0.45 + 0.35 * Math.sin(t * 0.29 + p2) + 0.2 * Math.sin(t * 0.83 + p1);
        bp.run(pink());
        d[i] = bp.bp * gust * 2.4;
      }
    },
    ocean(d, sr) {
      const pink = pinkSource();
      const brown = brownSource();
      const lp = svf(900, 0.7, sr);
      const period = 7;
      const off = rand() * period;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr + off;
        const ph = (t % period) / period;
        const swell = Math.pow(Math.sin(Math.PI * ph), 3);
        if (i % 64 === 0) lp.set(400 + 1600 * swell, 0.7);
        d[i] = lp.run(pink() * 0.8 + brown() * 0.4) * (0.25 + 1.1 * swell);
      }
    },
    static(d, sr) {
      const bp = svf(2600, 0.8, sr);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        bp.run(rand() * 2 - 1);
        d[i] = bp.bp * 0.35 * (0.8 + 0.2 * Math.sin(t * 13.7) * Math.sin(t * 2.1));
      }
      const crackles = Math.floor((d.length / sr) * 25);
      for (let n = 0; n < crackles; n++) click(d, Math.floor(rand() * d.length), sr, 0.1 + rand() * 0.35, 0.0006);
    },
    cafe(d, sr) {
      // A handful of overlapping "talkers": formant-filtered noise with syllable rhythms.
      const talkers = Array.from({ length: 6 }, () => ({
        src: pinkSource(), f1: svf(500, 6, sr), f2: svf(1500, 8, sr),
        vol: 0.5 + rand() * 0.6, rate: 3.5 + rand() * 2.5, phase: rand(), nextSyl: 0, talking: rand() < 0.6, nextTurn: rand() * 4,
      }));
      const lp = svf(3200, 0.7, sr);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        let sum = 0;
        for (const k of talkers) {
          if (t >= k.nextTurn) {
            k.talking = !k.talking;
            k.nextTurn = t + (k.talking ? 1.5 + rand() * 4 : 0.5 + rand() * 3);
          }
          if (t >= k.nextSyl) {
            k.f1.set(300 + rand() * 600, 6);
            k.f2.set(900 + rand() * 1700, 8);
            k.nextSyl = t + 1 / k.rate;
          }
          k.phase += k.rate / sr;
          if (k.phase >= 1) k.phase -= 1;
          const syl = k.phase < 0.5 ? 16 * k.phase * (0.5 - k.phase) : 0; // syllable bump (cheap half-sine)
          const x = k.src();
          k.f1.run(x);
          k.f2.run(x);
          sum += (k.f1.bp + k.f2.bp * 0.6) * syl * k.vol * (k.talking ? 1 : 0.08);
        }
        d[i] = lp.run(sum) * 0.9;
      }
      const clinks = Math.floor((d.length / sr) * 0.6);
      for (let n = 0; n < clinks; n++) {
        const i0 = Math.floor(rand() * d.length);
        const f = 2200 + rand() * 1800;
        ping(d, i0, sr, f, 0.05, 0.08);
        ping(d, i0, sr, f * 2.7, 0.025, 0.05);
      }
    },
    spaceship(d, sr) {
      const brown = brownSource();
      const lp = svf(180, 0.9, sr);
      const air = svf(3000, 0.6, sr);
      const pink = pinkSource();
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        const hum = Math.sin(2 * Math.PI * 55 * t) * 0.35 + Math.sin(2 * Math.PI * 110.4 * t) * 0.22 + Math.sin(2 * Math.PI * 165.2 * t) * 0.1;
        air.run(pink());
        d[i] = hum * (0.85 + 0.15 * Math.sin(t * 0.7)) + lp.run(brown()) * 0.7 + air.bp * 0.08;
      }
    },
    fire(d, sr) {
      const brown = brownSource();
      const lp = svf(300, 0.7, sr);
      for (let i = 0; i < d.length; i++) d[i] = lp.run(brown()) * 0.35;
      const crackles = Math.floor((d.length / sr) * 40);
      for (let n = 0; n < crackles; n++) {
        const i0 = Math.floor(rand() * d.length);
        const big = rand() < 0.12;
        click(d, i0, sr, big ? 0.5 + rand() * 0.4 : 0.05 + rand() * 0.2, big ? 0.003 : 0.0008 + rand() * 0.001);
      }
    },
    underwater(d, sr) {
      const brown = brownSource();
      const lp = svf(260, 0.8, sr);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        d[i] = lp.run(brown()) * (0.8 + 0.2 * Math.sin(t * 0.5));
      }
      const bubbles = Math.floor((d.length / sr) * 6);
      for (let n = 0; n < bubbles; n++) {
        let i0 = Math.floor(rand() * d.length);
        const burst = 1 + Math.floor(rand() * 4);
        for (let b = 0; b < burst; b++) {
          const f0 = 250 + rand() * 500;
          ping(d, i0, sr, f0, 0.08 + rand() * 0.1, 0.015 + rand() * 0.02, f0 * 8);
          i0 += Math.floor(sr * (0.03 + rand() * 0.08));
          if (i0 >= d.length) break;
        }
      }
    },
  };

  const LOOP_SECONDS = { rain: 10, storm: 16, wind: 16, ocean: 14, static: 8, cafe: 14, spaceship: 12, fire: 10, underwater: 12 };
  const cache = new WeakMap();

  /** Seamless looping AudioBuffer for a background (cached per AudioContext), or null for "none". */
  E.makeBackground = (ctx, id) => {
    if (!GEN[id]) return null;
    let perCtx = cache.get(ctx);
    if (!perCtx) cache.set(ctx, (perCtx = new Map()));
    if (perCtx.has(id)) return perCtx.get(id);
    const sr = ctx.sampleRate;
    const n = Math.floor(LOOP_SECONDS[id] * sr);
    const xf = Math.floor(sr * 1.5); // crossfade the end into the start so the loop is seamless
    const buffer = ctx.createBuffer(2, n, sr);
    const raw = new Float32Array(n + xf);
    GEN[id](raw, sr);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    let peak = 0;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      let v = raw[i];
      if (i < xf) {
        const w = i / xf;
        v = raw[i] * Math.sqrt(w) + raw[n + i] * Math.sqrt(1 - w);
      }
      if (!Number.isFinite(v)) v = 0;
      left[i] = v;
      energy += v * v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    // Ambience should sit well under a voice: normalise by average loudness (not peaks), capped so it never clips.
    const rms = Math.sqrt(energy / n);
    const norm = Math.min(peak > 0 ? 0.6 / peak : 1, rms > 0 ? 0.07 / rms : 1);
    const half = n >> 1; // the right channel is the same loop, half a loop later: wide stereo, still seamless
    for (let i = 0; i < n; i++) {
      left[i] *= norm;
    }
    for (let i = 0; i < n; i++) right[i] = left[(i + half) % n];
    perCtx.set(id, buffer);
    return buffer;
  };
})();
