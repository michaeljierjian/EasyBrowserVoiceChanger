/*
 * Easy Browser Voice Changer — starter sound library.
 * Every sound is synthesized with the Web Audio API (OfflineAudioContext), so they're
 * original, free to use, and cost nothing to download. Added sounds are stored like any
 * other soundboard sound.
 */
(() => {
  'use strict';
  const E = (globalThis.EBVC = globalThis.EBVC || {});
  if (E.SFX) return;
  const SR = 44100;

  const off = (seconds) => new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
  const noiseBuffer = (ctx, seconds, color = 'white') => {
    const b = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (color === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  };
  const noise = (ctx, t, dur, color) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, dur + 0.05, color);
    src.start(t);
    src.stop(t + dur + 0.05);
    return src;
  };
  const env = (ctx, t, attack, hold, release, peak = 1) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    return g;
  };
  const filter = (ctx, type, freq, q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  };
  const osc = (ctx, type, freq, t, dur) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    o.stop(t + dur);
    return o;
  };
  const shaper = (ctx, amount) => {
    const ws = ctx.createWaveShaper();
    const n = 1024;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * amount); }
    ws.curve = c;
    return ws;
  };
  const bell = (ctx, out, t, freq, dur, vol = 0.3) => {
    for (const [mult, v] of [[1, 1], [2.76, 0.4], [5.4, 0.2], [8.9, 0.1]]) {
      const o = osc(ctx, 'sine', freq * mult, t, dur);
      const g = env(ctx, t, 0.002, 0, dur / mult, vol * v);
      o.connect(g).connect(out);
    }
  };

  const SOUNDS = [
    {
      id: 'airhorn', name: 'Air horn', seconds: 2.2, async draw(ctx, out) {
        const dist = shaper(ctx, 3);
        const bp = filter(ctx, 'bandpass', 1200, 0.6);
        dist.connect(bp).connect(out);
        const blasts = [[0, 0.22], [0.3, 0.22], [0.6, 1.3]];
        for (const [t, d] of blasts) {
          const g = env(ctx, t, 0.01, d, 0.12, 0.35);
          g.connect(dist);
          for (const f of [466, 554, 698, 932]) {
            const o = osc(ctx, 'sawtooth', f, t, d + 0.2);
            o.frequency.setValueAtTime(f * 0.94, t);
            o.frequency.linearRampToValueAtTime(f, t + 0.05);
            o.connect(g);
          }
        }
      },
    },
    {
      id: 'rimshot', name: 'Ba-dum-tss', seconds: 1.8, async draw(ctx, out) {
        for (const [t, f] of [[0, 180], [0.18, 140]]) {
          const o = osc(ctx, 'sine', f * 1.6, t, 0.4);
          o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
          o.connect(env(ctx, t, 0.002, 0, 0.3, 0.6)).connect(out);
          noise(ctx, t, 0.1).connect(filter(ctx, 'bandpass', 1800, 1)).connect(env(ctx, t, 0.001, 0, 0.08, 0.3)).connect(out);
        }
        const t = 0.42;
        noise(ctx, t, 1.3).connect(filter(ctx, 'highpass', 6000)).connect(env(ctx, t, 0.002, 0, 1.2, 0.45)).connect(out);
      },
    },
    {
      id: 'trombone', name: 'Sad trombone', seconds: 3.4, async draw(ctx, out) {
        const notes = [[0, 233, 0.45], [0.5, 220, 0.45], [1.0, 208, 0.45], [1.5, 196, 1.6]];
        for (const [t, f, d] of notes) {
          const o = osc(ctx, 'sawtooth', f, t, d + 0.1);
          if (d > 1) {
            const lfo = osc(ctx, 'sine', 5.5, t + 0.3, d);
            const depth = ctx.createGain();
            depth.gain.value = 5;
            lfo.connect(depth).connect(o.frequency);
          }
          const lp = filter(ctx, 'lowpass', 400, 4);
          lp.frequency.setValueAtTime(350, t);
          lp.frequency.linearRampToValueAtTime(1400, t + 0.15);
          lp.frequency.linearRampToValueAtTime(700, t + d);
          o.connect(lp).connect(env(ctx, t, 0.04, d - 0.1, 0.15, 0.4)).connect(out);
        }
      },
    },
    {
      id: 'buzzer', name: 'Wrong buzzer', seconds: 1.1, async draw(ctx, out) {
        const g = env(ctx, 0, 0.01, 0.8, 0.1, 0.25);
        g.connect(filter(ctx, 'lowpass', 2500)).connect(out);
        for (const f of [150, 155.5]) osc(ctx, 'square', f, 0, 1).connect(g);
      },
    },
    {
      id: 'ding', name: 'Correct ding', seconds: 1.8, async draw(ctx, out) {
        bell(ctx, out, 0, 1318.5, 1.2, 0.35);
        bell(ctx, out, 0.16, 1661.2, 1.5, 0.35);
      },
    },
    {
      id: 'drumroll', name: 'Drum roll', seconds: 3.4, async draw(ctx, out) {
        const bp = filter(ctx, 'bandpass', 2200, 0.8);
        bp.connect(out);
        let t = 0;
        while (t < 2.1) {
          const vol = 0.08 + (t / 2.1) * 0.3;
          noise(ctx, t, 0.05).connect(env(ctx, t, 0.001, 0, 0.04, vol)).connect(bp);
          t += 0.045 - (t / 2.1) * 0.012;
        }
        const c = 2.15;
        noise(ctx, c, 1.3).connect(filter(ctx, 'highpass', 4000)).connect(env(ctx, c, 0.002, 0, 1.2, 0.5)).connect(out);
        const k = osc(ctx, 'sine', 120, c, 0.4);
        k.frequency.exponentialRampToValueAtTime(50, c + 0.25);
        k.connect(env(ctx, c, 0.002, 0, 0.35, 0.7)).connect(out);
      },
    },
    {
      id: 'laser', name: 'Laser', seconds: 0.7, async draw(ctx, out) {
        for (const t of [0, 0.28]) {
          const o = osc(ctx, 'sawtooth', 1800, t, 0.3);
          o.frequency.exponentialRampToValueAtTime(180, t + 0.25);
          o.connect(filter(ctx, 'lowpass', 3500)).connect(env(ctx, t, 0.003, 0.05, 0.2, 0.3)).connect(out);
        }
      },
    },
    {
      id: 'boing', name: 'Boing', seconds: 1.0, async draw(ctx, out) {
        const o = osc(ctx, 'sine', 140, 0, 0.9);
        o.frequency.exponentialRampToValueAtTime(420, 0.12);
        const lfo = osc(ctx, 'sine', 14, 0, 0.9);
        const depth = ctx.createGain();
        depth.gain.setValueAtTime(90, 0);
        depth.gain.exponentialRampToValueAtTime(2, 0.85);
        lfo.connect(depth).connect(o.frequency);
        o.connect(env(ctx, 0, 0.005, 0.05, 0.75, 0.6)).connect(out);
      },
    },
    {
      id: 'whoosh', name: 'Whoosh', seconds: 1.1, async draw(ctx, out) {
        const bp = filter(ctx, 'bandpass', 300, 2);
        bp.frequency.setValueAtTime(250, 0);
        bp.frequency.exponentialRampToValueAtTime(3000, 0.45);
        bp.frequency.exponentialRampToValueAtTime(400, 1.0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, 0);
        g.gain.linearRampToValueAtTime(0.9, 0.45);
        g.gain.linearRampToValueAtTime(0, 1.05);
        noise(ctx, 0, 1.05).connect(bp).connect(g).connect(out);
      },
    },
    {
      id: 'applause', name: 'Applause', seconds: 3.5, async draw(ctx, out) {
        const bus = ctx.createGain();
        bus.gain.setValueAtTime(0, 0);
        bus.gain.linearRampToValueAtTime(1, 0.5);
        bus.gain.setValueAtTime(1, 2.6);
        bus.gain.linearRampToValueAtTime(0, 3.4);
        bus.connect(out);
        for (let i = 0; i < 380; i++) {
          const t = Math.random() * 3.3;
          noise(ctx, t, 0.03).connect(filter(ctx, 'bandpass', 900 + Math.random() * 1800, 1.5))
            .connect(env(ctx, t, 0.001, 0, 0.025, 0.15 + Math.random() * 0.25)).connect(bus);
        }
      },
    },
    {
      id: 'crickets', name: 'Crickets', seconds: 3.2, async draw(ctx, out) {
        for (let group = 0; group < 5; group++) {
          const t0 = group * 0.62 + Math.random() * 0.05;
          for (let c = 0; c < 3; c++) {
            const t = t0 + c * 0.06;
            const o = osc(ctx, 'sine', 4300 + Math.random() * 200, t, 0.05);
            const am = osc(ctx, 'square', 220, t, 0.05);
            const g = env(ctx, t, 0.003, 0.02, 0.02, 0.12);
            const mod = ctx.createGain();
            mod.gain.value = 0;
            am.connect(mod.gain);
            o.connect(mod).connect(g).connect(out);
          }
        }
      },
    },
    {
      id: 'scratch', name: 'Record scratch', seconds: 0.9, async draw(ctx, out) {
        const bp = filter(ctx, 'bandpass', 1200, 1.2);
        bp.frequency.setValueAtTime(600, 0);
        bp.frequency.linearRampToValueAtTime(2600, 0.12);
        bp.frequency.linearRampToValueAtTime(500, 0.3);
        bp.frequency.linearRampToValueAtTime(2200, 0.45);
        bp.frequency.linearRampToValueAtTime(400, 0.75);
        noise(ctx, 0, 0.8).connect(bp).connect(env(ctx, 0, 0.005, 0.6, 0.15, 0.8)).connect(out);
        const o = osc(ctx, 'sawtooth', 120, 0, 0.8);
        o.frequency.linearRampToValueAtTime(380, 0.12);
        o.frequency.linearRampToValueAtTime(90, 0.3);
        o.frequency.linearRampToValueAtTime(330, 0.45);
        o.frequency.linearRampToValueAtTime(70, 0.75);
        o.connect(filter(ctx, 'lowpass', 1500)).connect(env(ctx, 0, 0.005, 0.6, 0.15, 0.12)).connect(out);
      },
    },
    {
      id: 'countdown', name: 'Countdown', seconds: 3.6, async draw(ctx, out) {
        for (const t of [0, 1, 2]) osc(ctx, 'sine', 880, t, 0.2).connect(env(ctx, t, 0.005, 0.12, 0.05, 0.35)).connect(out);
        osc(ctx, 'sine', 1760, 3, 0.6).connect(env(ctx, 3, 0.005, 0.45, 0.1, 0.35)).connect(out);
      },
    },
    {
      id: 'fanfare', name: 'Victory fanfare', seconds: 2.4, async draw(ctx, out) {
        const notes = [[0, 523.3, 0.14], [0.16, 523.3, 0.14], [0.32, 523.3, 0.14], [0.48, 659.3, 0.3], [0.82, 587.3, 0.14], [0.98, 659.3, 0.14], [1.14, 784, 1.0]];
        for (const [t, f, d] of notes) {
          for (const det of [0, 4, -4]) {
            const o = osc(ctx, 'sawtooth', f, t, d + 0.15);
            o.detune.value = det;
            const lp = filter(ctx, 'lowpass', 900, 1);
            lp.frequency.setValueAtTime(700, t);
            lp.frequency.linearRampToValueAtTime(2600, t + 0.06);
            o.connect(lp).connect(env(ctx, t, 0.02, d - 0.04, 0.15, 0.12)).connect(out);
          }
        }
      },
    },
    {
      id: 'kaching', name: 'Ka-ching', seconds: 1.6, async draw(ctx, out) {
        noise(ctx, 0, 0.06).connect(filter(ctx, 'bandpass', 3000, 2)).connect(env(ctx, 0, 0.001, 0, 0.05, 0.6)).connect(out);
        noise(ctx, 0.08, 0.05).connect(filter(ctx, 'bandpass', 1800, 2)).connect(env(ctx, 0.08, 0.001, 0, 0.04, 0.5)).connect(out);
        bell(ctx, out, 0.16, 2093, 1.3, 0.3);
        bell(ctx, out, 0.16, 2637, 1.2, 0.2);
      },
    },
    {
      id: 'explosion', name: 'Explosion', seconds: 3.0, async draw(ctx, out) {
        const lp = filter(ctx, 'lowpass', 3000, 0.8);
        lp.frequency.setValueAtTime(4000, 0);
        lp.frequency.exponentialRampToValueAtTime(120, 2.5);
        noise(ctx, 0, 2.9, 'brown').connect(lp).connect(env(ctx, 0, 0.005, 0.1, 2.6, 1.2)).connect(out);
        noise(ctx, 0, 0.3).connect(filter(ctx, 'lowpass', 2500)).connect(env(ctx, 0, 0.002, 0, 0.25, 0.6)).connect(out);
        const k = osc(ctx, 'sine', 90, 0, 1.2);
        k.frequency.exponentialRampToValueAtTime(30, 1);
        k.connect(env(ctx, 0, 0.003, 0.05, 1, 0.8)).connect(out);
      },
    },
  ];

  E.SFX = SOUNDS.map(({ id, name }) => ({ id, name }));

  /** Render one starter sound to an AudioBuffer (cached). */
  const rendered = new Map();
  E.renderSfx = (id) => {
    if (rendered.has(id)) return rendered.get(id);
    const def = SOUNDS.find((x) => x.id === id);
    if (!def) return Promise.reject(new Error('Unknown sound'));
    const p = (async () => {
      const ctx = off(def.seconds);
      const master = ctx.createGain();
      master.gain.value = 0.9;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.ratio.value = 20;
      master.connect(limiter).connect(ctx.destination);
      await def.draw(ctx, master);
      const buf = await ctx.startRendering();
      const d = buf.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
      if (peak > 0.9) for (let i = 0; i < d.length; i++) d[i] *= 0.9 / peak; // never clip
      return buf;
    })();
    rendered.set(id, p);
    return p;
  };
})();
