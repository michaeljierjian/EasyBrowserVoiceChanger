/*
 * Automated checks for Easy Browser Voice Changer (Chromium + Playwright, fake microphone).
 *
 *   npm test                 # or: node tests/run.cjs
 *   (needs a display for the extension part; on a headless Linux box: xvfb-run node tests/run.cjs)
 *
 * 1. Engine: pitch shifting lands on the right note; every built-in voice is stable.
 * 2. Studio (as a plain web page): start, voices, soundboard, voice editor, share codes.
 * 3. Extension: website mode changes the mic on a page, popup controls it, soundboard reaches the call.
 */
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const SHOTS = process.env.SHOTS_DIR || '';
const MEDIA_ARGS = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `  (${detail})` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function writeTestWav(file, seconds = 1.5, freq = 660) {
  const rate = 44100;
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 16000), 44 + i * 2);
  fs.writeFileSync(file, buf);
}

function watchErrors(page, label, errors) {
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label}: ${m.text()}`); });
}

async function engineTests(page) {
  console.log('\nEngine');
  const pitch = await page.evaluate(async () => {
    const E = window.EBVC;
    const peak = (data, sr) => {
      let best = 0;
      let bestF = 0;
      for (let f = 80; f <= 2400; f += 1) {
        const w = (2 * Math.PI * f) / sr;
        const c = 2 * Math.cos(w);
        let s1 = 0;
        let s2 = 0;
        for (let i = 0; i < data.length; i++) {
          const s0 = data[i] + c * s1 - s2;
          s2 = s1;
          s1 = s0;
        }
        const p = s1 * s1 + s2 * s2 - c * s1 * s2;
        if (p > best) { best = p; bestF = f; }
      }
      return bestF;
    };
    const out = {};
    for (const st of [-12, -7, -4, 0, 3, 5, 9, 12]) {
      const sr = 48000;
      const ctx = new OfflineAudioContext(1, sr, sr);
      const osc = ctx.createOscillator();
      osc.frequency.value = 440;
      const chain = E.createVoiceChain(ctx);
      chain.set({ ...E.VOICE_DEFAULTS, pitch: st });
      osc.connect(chain.input);
      chain.output.connect(ctx.destination);
      osc.start();
      const buf = await ctx.startRendering();
      out[st] = peak(buf.getChannelData(0).subarray(sr * 0.3, sr * 0.8), sr);
    }
    return out;
  });
  for (const [st, f] of Object.entries(pitch)) {
    const want = 440 * Math.pow(2, Number(st) / 12);
    check(`pitch ${st > 0 ? '+' : ''}${st} st → ${Math.round(want)} Hz`, Math.abs(f - want) / want < 0.03, `got ${f} Hz`);
  }

  const voices = await page.evaluate(async () => {
    const E = window.EBVC;
    const res = [];
    for (const v of E.BUILTIN_VOICES) {
      const sr = 48000;
      const ctx = new OfflineAudioContext(2, sr * 2, sr);
      // speech-ish test signal: buzzy 140 Hz tone, syllable-like envelope
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 140;
      const env = ctx.createGain();
      env.gain.value = 0;
      for (let t = 0; t < 2; t += 0.25) {
        env.gain.setValueAtTime(0, t);
        env.gain.linearRampToValueAtTime(0.3, t + 0.05);
        env.gain.linearRampToValueAtTime(0, t + 0.2);
      }
      const chain = E.createVoiceChain(ctx);
      chain.set(v);
      osc.connect(env).connect(chain.input);
      chain.output.connect(ctx.destination);
      osc.start();
      const buf = await ctx.startRendering();
      const d = buf.getChannelData(0);
      let sum = 0;
      let peak = 0;
      let finite = true;
      for (let i = 0; i < d.length; i++) {
        if (!Number.isFinite(d[i])) finite = false;
        sum += d[i] * d[i];
        peak = Math.max(peak, Math.abs(d[i]));
      }
      res.push({ name: v.name, rms: Math.sqrt(sum / d.length), peak, finite });
    }
    return res;
  });
  const bad = voices.filter((v) => !v.finite || v.rms < 0.01 || v.peak > 3);
  check(`all ${voices.length} built-in voices produce clean, stable audio`, bad.length === 0,
    bad.map((v) => `${v.name}: rms ${v.rms.toFixed(3)} peak ${v.peak.toFixed(2)}`).join(', '));

  console.log('\nAutotune');
  const det = await page.evaluate(() => {
    const E = window.EBVC;
    const sr = 48000;
    const tone = (f) => Float32Array.from({ length: 2048 }, (_, i) => 0.4 * Math.sin((2 * Math.PI * f * i) / sr) + 0.15 * Math.sin((4 * Math.PI * f * i) / sr));
    return {
      freqs: [110, 196, 220, 440, 660].map((f) => [f, E.detectPitch(tone(f), sr)]),
      silence: E.detectPitch(new Float32Array(2048), sr),
      noise: E.detectPitch(Float32Array.from({ length: 2048 }, () => Math.random() * 0.6 - 0.3), sr),
      a: E.nearestNote(450), aMajor: E.nearestNote(450, 0, 1), bMajor: E.nearestNote(470, 0, 1), dMinor: E.nearestNote(311, 2, 2),
    };
  });
  check('pitch detector finds the note being sung', det.freqs.every(([f, got]) => Math.abs(got - f) / f < 0.015),
    det.freqs.map(([f, got]) => `${f}→${got.toFixed(1)}`).join(' '));
  check('…and ignores silence and noise', det.silence === 0 && det.noise === 0);
  check('notes snap to the right key and scale',
    Math.abs(det.a - 440) < 0.01 && Math.abs(det.aMajor - 440) < 0.01 && Math.abs(det.bMajor - 493.88) < 0.1 && Math.abs(det.dMinor - 293.66) < 0.1,
    `${det.a.toFixed(1)} ${det.aMajor.toFixed(1)} ${det.bMajor.toFixed(1)} ${det.dMinor.toFixed(1)}`);
  const live = await page.evaluate(async () => {
    const E = window.EBVC;
    const run = async (inF, params) => {
      const ctx = new AudioContext();
      await ctx.resume();
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = inF;
      const g = ctx.createGain();
      g.gain.value = 0.4;
      const chain = E.createVoiceChain(ctx);
      chain.set({ ...E.VOICE_DEFAULTS, ...params });
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      osc.connect(g).connect(chain.input);
      chain.output.connect(an);
      osc.start();
      await new Promise((r) => setTimeout(r, 900));
      const reads = [];
      const buf = new Float32Array(2048);
      for (let i = 0; i < 6; i++) {
        an.getFloatTimeDomainData(buf);
        reads.push(E.detectPitch(buf, ctx.sampleRate));
        await new Promise((r) => setTimeout(r, 60));
      }
      chain.dispose();
      ctx.close();
      reads.sort((a, b) => a - b);
      return reads[3];
    };
    return {
      chromatic: await run(450, { autotune: 1 }),
      major: await run(470, { autotune: 1, autotuneScale: 1 }),
      withPitch: await run(220, { autotune: 1, pitch: 5.4 }),
    };
  });
  check('live: an off-key tone (450 Hz) is pulled onto A (440 Hz)', Math.abs(live.chromatic - 440) / 440 < 0.02, `${live.chromatic.toFixed(1)} Hz`);
  check('live: in C major, 470 Hz is pulled onto B (494 Hz)', Math.abs(live.major - 493.88) / 493.88 < 0.02, `${live.major.toFixed(1)} Hz`);
  // The smooth (AudioWorklet) pitch shifter the Studio uses.
  const wk = await page.evaluate(async () => {
    const E = window.EBVC;
    E.PITCH_WORKLET_URL = '../shared/pitch-worklet.js';
    const peak = (data, sr) => {
      let best = 0, bestF = 0;
      for (let f = 80; f <= 1000; f += 1) {
        const c = 2 * Math.cos((2 * Math.PI * f) / sr);
        let s1 = 0, s2 = 0;
        for (let i = 0; i < data.length; i++) { const s0 = data[i] + c * s1 - s2; s2 = s1; s1 = s0; }
        const p = s1 * s1 + s2 * s2 - c * s1 * s2;
        if (p > best) { best = p; bestF = f; }
      }
      return bestF;
    };
    const out = {};
    for (const st of [-12, -7, -3, 3, 7, 12]) {
      const sr = 48000;
      const ctx = new OfflineAudioContext(1, sr * 1.2, sr);
      if (!(await E.loadPitchWorklet(ctx))) return { failed: true };
      const osc = ctx.createOscillator();
      osc.frequency.value = 220;
      const chain = E.createVoiceChain(ctx);
      chain.set({ ...E.VOICE_DEFAULTS, pitch: st });
      osc.connect(chain.input);
      chain.output.connect(ctx.destination);
      osc.start();
      const buf = await ctx.startRendering();
      out[st] = { f: peak(buf.getChannelData(0).subarray(sr * 0.4, sr * 1.1), sr), worklet: chain.usesWorklet };
    }
    return out;
  });
  check('smooth pitch shifter loads and is used', !wk.failed && Object.values(wk).every((x) => x.worklet));
  for (const [st, x] of Object.entries(wk)) {
    const want = 220 * Math.pow(2, Number(st) / 12);
    check(`smooth shifter: ${st > 0 ? '+' : ''}${st} st → ${Math.round(want)} Hz`, Math.abs(x.f - want) / want < 0.03, `got ${x.f} Hz`);
  }
  const chop = await page.evaluate(async () => {
    const E = window.EBVC;
    const measure = async (params) => {
      const ctx = new AudioContext();
      await ctx.resume();
      await E.loadPitchWorklet(ctx);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 223;
      const vib = ctx.createOscillator(); vib.frequency.value = 5.5; const vd = ctx.createGain(); vd.gain.value = 3; vib.connect(vd).connect(osc.frequency);
      const lp = ctx.createBiquadFilter(); lp.frequency.value = 2500;
      const g = ctx.createGain(); g.gain.value = 0.3;
      const chain = E.createVoiceChain(ctx); chain.set({ ...E.VOICE_DEFAULTS, ...params });
      osc.connect(lp).connect(g).connect(chain.input);
      const cap = []; const sp = ctx.createScriptProcessor(2048, 1, 1);
      sp.onaudioprocess = (e) => cap.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      chain.output.connect(sp); sp.connect(ctx.destination);
      osc.start(); vib.start();
      await new Promise((r) => setTimeout(r, 3000));
      chain.dispose(); ctx.close();
      const all = new Float32Array(cap.length * 2048); cap.forEach((c, i) => all.set(c, i * 2048));
      const sr = ctx.sampleRate; const seg = all.subarray(sr * 1, sr * 2.7);
      const w = Math.floor(sr * 0.01); const env = [];
      for (let i = 0; i + w <= seg.length; i += w) { let s2 = 0; for (let j = i; j < i + w; j++) s2 += seg[j] * seg[j]; env.push(Math.sqrt(s2 / w)); }
      const mean = env.reduce((a, b) => a + b) / env.length;
      return Math.sqrt(env.reduce((a, b) => a + (b - mean) ** 2, 0) / env.length) / mean;
    };
    return { clean: await measure({}), tuned: await measure({ autotune: 1 }) };
  });
  const glide = await page.evaluate(async () => {
    const E = window.EBVC;
    const run = async (level, tuneRobot = 0) => {
      const ctx = new AudioContext();
      await ctx.resume();
      await E.loadPitchWorklet(ctx);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      const t0 = ctx.currentTime + 0.2;
      osc.frequency.setValueAtTime(150, t0); // a voice sliding up and down, like speech
      osc.frequency.exponentialRampToValueAtTime(260, t0 + 1.5);
      osc.frequency.exponentialRampToValueAtTime(150, t0 + 3);
      const lp = ctx.createBiquadFilter(); lp.frequency.value = 2500;
      const g = ctx.createGain(); g.gain.value = level;
      const chain = E.createVoiceChain(ctx); chain.set({ ...E.VOICE_DEFAULTS, autotune: 1, tuneRobot });
      osc.connect(lp).connect(g).connect(chain.input);
      const cap = []; const sp = ctx.createScriptProcessor(2048, 1, 1);
      sp.onaudioprocess = (e) => cap.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      chain.output.connect(sp); sp.connect(ctx.destination);
      osc.start();
      await new Promise((r) => setTimeout(r, 3600));
      chain.dispose(); ctx.close();
      const all = new Float32Array(cap.length * 2048); cap.forEach((c, i) => all.set(c, i * 2048));
      const sr = ctx.sampleRate; const seg = all.subarray(sr * 0.4, sr * 3.2);
      let on = 0, n = 0;
      for (let i = 0; i + 1024 <= seg.length; i += 480) {
        const x = seg.subarray(i, i + 1024); let best = 0, lagB = 0;
        for (let lag = 150; lag <= 340; lag++) { let s2 = 0; for (let k = 0; k < 1024 - lag; k++) s2 += x[k] * x[k + lag]; if (s2 > best) { best = s2; lagB = lag; } }
        if (!lagB) continue;
        const midi = 69 + 12 * Math.log2(sr / lagB / 440);
        n++; if (Math.abs(midi - Math.round(midi)) * 100 < 15) on++;
      }
      return on / n;
    };
    return { normal: await run(0.2), quiet: await run(0.01), robot: await run(0.2, 1) };
  });
  // Real autotune (PSOLA) on a voice-like signal: jittery, drifting pitch through vowel resonances.
  const psola = await page.evaluate(async () => {
    const E = window.EBVC;
    const sr = 48000;
    const render = async (params) => {
      const ctx = new OfflineAudioContext(1, sr * 4, sr);
      await E.loadPitchWorklet(ctx);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      let f = 130; let t = 0; let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
      osc.frequency.setValueAtTime(f, 0);
      while (t < 4) { t += 0.02; f = Math.min(260, Math.max(100, f * Math.pow(2, (rnd() * 0.5 + Math.sin(t * 2.3) * 0.25) / 12))); osc.frequency.linearRampToValueAtTime(f, t); }
      const env = ctx.createGain(); env.gain.value = 0;
      for (let s = 0.1; s < 3.9; s += 0.5) { env.gain.setValueAtTime(0, s); env.gain.linearRampToValueAtTime(0.35, s + 0.04); env.gain.setValueAtTime(0.35, s + 0.36); env.gain.linearRampToValueAtTime(0, s + 0.42); }
      const f1 = ctx.createBiquadFilter(); f1.type = 'peaking'; f1.frequency.value = 700; f1.Q.value = 3; f1.gain.value = 14;
      const f2 = ctx.createBiquadFilter(); f2.type = 'peaking'; f2.frequency.value = 1200; f2.Q.value = 4; f2.gain.value = 10;
      const lp = ctx.createBiquadFilter(); lp.frequency.value = 3500;
      const chain = E.createVoiceChain(ctx); chain.set({ ...E.VOICE_DEFAULTS, ...params });
      osc.connect(f1).connect(f2).connect(lp).connect(env).connect(chain.input); chain.output.connect(ctx.destination); osc.start();
      return (await ctx.startRendering()).getChannelData(0);
    };
    const onNote = (d) => {
      const W = 1024, tauMax = Math.floor(sr / 80); let on = 0, n = 0;
      for (let s = 0; s + W + tauMax < d.length; s += 480) {
        let e = 0; for (let j = 0; j < W; j++) e += d[s + j] * d[s + j];
        if (Math.sqrt(e / W) < 0.02) continue;
        const df = new Float32Array(tauMax + 1); let run = 0, tau = 0;
        for (let k = 1; k <= tauMax; k++) { let acc = 0; for (let j = 0; j < W; j++) { const x = d[s + j] - d[s + j + k]; acc += x * x; } run += acc; df[k] = acc * k / (run || 1); }
        for (let k = 160; k < tauMax; k++) if (df[k] < 0.2 && df[k] <= df[k + 1]) { tau = k; break; }
        if (!tau) continue;
        const a = df[tau - 1], c = df[tau + 1], b = df[tau]; const den = a - 2 * b + c;
        const m = 69 + 12 * Math.log2(sr / (tau + (den ? 0.5 * (a - c) / den : 0)) / 440);
        n++; if (Math.abs(m - Math.round(m)) * 100 < 10) on++;
      }
      return on / (n || 1);
    };
    return { off: onNote(await render({})), hard: onNote(await render({ autotune: 1 })) };
  });
  const demo = await page.evaluate(async () => {
    const E = window.EBVC;
    const { buffer, real } = await E.renderTuneDemo({ autotune: 1 });
    const d = buffer.getChannelData(0); const sr = buffer.sampleRate; const half = Math.floor(sr * 3.4);
    const onNote = (x) => {
      let on = 0, n = 0;
      for (let s = Math.floor(sr * 0.3); s + 2048 < Math.floor(sr * 2.9); s += 960) {
        const w = x.subarray(s, s + 2048); let best = 0, lagB = 0;
        for (let lag = 140; lag <= 340; lag++) { let a = 0; for (let k = 0; k < 2048 - lag; k++) a += w[k] * w[k + lag]; if (a > best) { best = a; lagB = lag; } }
        if (!lagB) continue; n++;
        const m = 69 + 12 * Math.log2(sr / lagB / 440); if (Math.abs(m - Math.round(m)) * 100 < 15) on++;
      }
      return on / (n || 1);
    };
    return { real, plain: onNote(d.subarray(0, half)), tuned: onNote(d.subarray(half + Math.floor(sr * 0.5))) };
  });
  const demo96 = await page.evaluate(async () => {
    const { buffer, real } = await window.EBVC.renderTuneDemo({ autotune: 1 }, 96000);
    const d = buffer.getChannelData(0); const sr = buffer.sampleRate; const half = Math.floor(sr * 3.4);
    const x = d.subarray(half + Math.floor(sr * 0.5));
    let on = 0, n = 0;
    for (let s = Math.floor(sr * 0.3); s + 4096 < Math.floor(sr * 2.9); s += 1920) {
      const w = x.subarray(s, s + 4096); let best = 0, lagB = 0;
      for (let lag = Math.floor(sr / 340); lag <= Math.ceil(sr / 140); lag++) { let a = 0; for (let k = 0; k < 4096 - lag; k += 2) a += w[k] * w[k + lag]; if (a > best) { best = a; lagB = lag; } }
      if (!lagB) continue; n++;
      const m = 69 + 12 * Math.log2(sr / lagB / 440); if (Math.abs(m - Math.round(m)) * 100 < 15) on++;
    }
    return { real, tuned: on / (n || 1) };
  });
  const scaleTest = await page.evaluate(async () => {
    const E = window.EBVC;
    const notesOf = async (voice) => {
      const { buffer } = await E.renderTuneDemo(voice);
      const d = buffer.getChannelData(0); const sr = buffer.sampleRate; const x = d.subarray(Math.floor(sr * 3.9));
      const classes = [];
      for (let s = Math.floor(sr * 0.3); s + 2048 < Math.floor(sr * 2.9); s += 960) {
        const w = x.subarray(s, s + 2048); let best = 0, lagB = 0;
        for (let lag = 140; lag <= 340; lag++) { let a = 0; for (let k = 0; k < 2048 - lag; k++) a += w[k] * w[k + lag]; if (a > best) { best = a; lagB = lag; } }
        if (lagB) classes.push(((Math.round(69 + 12 * Math.log2(sr / lagB / 440)) % 12) + 12) % 12);
      }
      return classes;
    };
    const penta = [0, 2, 4, 7, 9];
    const inPenta = (cs) => cs.filter((c) => penta.includes(c)).length / (cs.length || 1);
    const p = await notesOf({ autotune: 1, autotuneScale: 3 });
    const c = await notesOf({ autotune: 1, autotuneScale: 0 });
    const hard = E.BUILTIN_VOICES.find((v) => v.id === 'hardtune');
    return { penta: inPenta(p), chromatic: inPenta(c), kinds: new Set(c).size, hardScale: hard.autotuneScale, names: E.SCALE_NAMES };
  });
  check('a scale setting takes effect right from the first sound (pentatonic: only its 5 notes)', scaleTest.penta > 0.9 && scaleTest.chromatic < 0.75 && scaleTest.kinds >= 9,
    `pentatonic ${Math.round(scaleTest.penta * 100)}% on its notes, chromatic ${Math.round(scaleTest.chromatic * 100)}% (${scaleTest.kinds} different notes)`);
  const melodyTest = await page.evaluate(async () => {
    const E = window.EBVC;
    const topNote = async (voice) => {
      const { buffer } = await E.renderTuneDemo(voice);
      const d = buffer.getChannelData(0); const sr = buffer.sampleRate; const x = d.subarray(Math.floor(sr * 3.9));
      let top = 0;
      for (let s = Math.floor(sr * 0.3); s + 2048 < Math.floor(sr * 2.9); s += 960) {
        const w = x.subarray(s, s + 2048); let best = 0, lagB = 0;
        for (let lag = 60; lag <= 340; lag++) { let a = 0; for (let k = 0; k < 2048 - lag; k++) a += w[k] * w[k + lag]; if (a > best) { best = a; lagB = lag; } }
        if (lagB) top = Math.max(top, Math.round(69 + 12 * Math.log2(sr / lagB / 440)));
      }
      return top;
    };
    const plain = await topNote({ autotune: 1, autotuneScale: 3 });
    const melody = await topNote({ autotune: 1, autotuneScale: 3, tuneMelody: 1 });
    return { plain, melody, hard: E.BUILTIN_VOICES.find((v) => v.id === 'hardtune').tuneMelody };
  });
  check('"Tune melody" stretches your voice\'s ups and downs into bigger jumps', melodyTest.melody - melodyTest.plain >= 3, `highest note ${melodyTest.plain} → ${melodyTest.melody} (MIDI)`);
  check('…and Hard Tune uses it', melodyTest.hard >= 0.5);
  // A steady, even speaking voice (like most people's) must still jump between notes with Hard Tune.
  const steady = await page.evaluate(async () => {
    const E = window.EBVC; const sr = 48000;
    const notes = async (voice) => {
      const ctx = new OfflineAudioContext(1, sr * 6, sr); await E.loadPitchWorklet(ctx);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 112;
      const wob = ctx.createOscillator(); wob.frequency.value = 1.3; const wd = ctx.createGain(); wd.gain.value = 2.2; wob.connect(wd).connect(osc.frequency); // about ±0.35 semitones
      const f1 = ctx.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.value = 900;
      const g = ctx.createGain(); g.gain.value = 0.2;
      const chain = E.createVoiceChain(ctx); chain.set({ ...E.VOICE_DEFAULTS, ...voice });
      osc.connect(f1).connect(g).connect(chain.input); chain.output.connect(ctx.destination); osc.start(); wob.start();
      const d = (await ctx.startRendering()).getChannelData(0); const seen = new Set();
      for (let s = sr * 2; s + 4096 < d.length; s += 2400) {
        const w = d.subarray(s, s + 4096); let best = 0, lagB = 0;
        for (let lag = 240; lag <= 800; lag++) { let a = 0; for (let k = 0; k < 4096 - lag; k += 2) a += w[k] * w[k + lag]; if (a > best) { best = a; lagB = lag; } }
        if (lagB) seen.add(Math.round(69 + 12 * Math.log2(sr / lagB / 440)));
      }
      return seen.size;
    };
    const hard = E.BUILTIN_VOICES.find((v) => v.id === 'hardtune');
    return { plain: await notes({ autotune: 1 }), hard: await notes(hard) };
  });
  check('a steady speaking voice still jumps between several notes with Hard Tune', steady.hard >= 3 && steady.hard > steady.plain, `${steady.plain} note(s) without Tune melody → ${steady.hard} with Hard Tune`);
  check('Hard Tune snaps to a scale with big jumps, so it\'s easy to hear', scaleTest.names[scaleTest.hardScale] === 'Pentatonic', scaleTest.names[scaleTest.hardScale]);
  check('real autotune works at any sample rate (96 kHz)', demo96.real && demo96.tuned > 0.7, `${Math.round(demo96.tuned * 100)}% on a note`);
  check('the autotune example: a sliding voice, then the same voice snapped onto notes', demo.real && demo.tuned > 0.7 && demo.plain < 0.5,
    `${Math.round(demo.plain * 100)}% → ${Math.round(demo.tuned * 100)}% on a note (real autotune: ${demo.real})`);
  check('real autotune puts a natural voice right on the notes', psola.hard > 0.7 && psola.off < 0.4,
    `within 10¢ of a note: ${Math.round(psola.off * 100)}% natural → ${Math.round(psola.hard * 100)}% with autotune`);
  check('"Robot tune" sings along exactly on the notes', glide.robot > 0.8, `${Math.round(glide.robot * 100)}% on a note`);
  check('autotune locks a sliding voice onto notes (hard-tune effect)', glide.normal > 0.75, `${Math.round(glide.normal * 100)}% on a note (no autotune ≈ 30%)`);
  check('…even with a quiet microphone', glide.quiet > 0.75, `${Math.round(glide.quiet * 100)}% on a note`);
  check('autotune is smooth (no extra choppiness over the clean voice)', chop.tuned - chop.clean < 0.02,
    `volume stutter ${(chop.clean * 100).toFixed(1)}% clean → ${(chop.tuned * 100).toFixed(1)}% with autotune`);
  check('live: autotune works together with the pitch slider', Math.abs(live.withPitch - 293.66) / 293.66 < 0.02, `${live.withPitch.toFixed(1)} Hz (220 Hz +5.4 st → D)`);
}

async function studioTests(browser, base, wav) {
  console.log('\nStudio (web page mode)');
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, 'studio', errors);
  await page.goto(`${base}/extension/studio/studio.html`);
  await page.waitForSelector('.voice');
  await engineTests(page);

  console.log('\nStudio');
  const homeCount = await page.locator('#voices .voice').count();
  const N = await page.evaluate(() => window.EBVC.BUILTIN_VOICES.length);
  const P = await page.evaluate(() => window.EBVC.DEFAULT_PINNED.length);
  const customCount = () => page.evaluate(async () => (await window.EBVC.loadState()).customVoices.length);
  check('home shows your pinned voices', homeCount === P, `${homeCount} pinned`);
  check('a "more in the library" card leads to the rest', (await page.textContent('#voices .more-card')).includes(`${N - P} more`));

  await page.click('#startBtn');
  await page.waitForFunction(() => window.EBVC.studio.live.running, null, { timeout: 8000 });
  check('Start opens the mic and goes live', true);
  await page.waitForSelector('#discordTip:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('going live shows the "turn off Discord\'s noise suppression" tip', await page.isVisible('#discordTip') && (await page.textContent('#discordTip')).includes('Noise Suppression'));
  await page.click('#discordTipOk');
  await page.waitForFunction(async () => (await window.EBVC.loadState()).settings.discordTipSeen === true);
  check('…and "Got it" hides it for good', !(await page.isVisible('#discordTip')));
  let maxOut = 0;
  for (let i = 0; i < 30; i++) {
    maxOut = Math.max(maxOut, await page.evaluate(() => window.EBVC.studio.live.engine.level('out')));
    await sleep(70);
  }
  check('processed audio comes out of the engine', maxOut > 0.1, `meter ${maxOut.toFixed(2)}`);
  check('status shows Live', (await page.textContent('#statusText')) === 'Live');

  await page.locator('.voice:has(.name:text-is("Robot")) .pick').click();
  await page.waitForFunction(() => window.EBVC.studio.live.engine.chain.voice.robot === 0.8, null, { timeout: 3000 });
  check('clicking a voice applies it live', true);
  check('selected voice is highlighted', (await page.textContent('.voice.active .name')).startsWith('Robot'));

  await page.click('label:has(#enabled)');
  await page.waitForFunction(() => document.getElementById('enabled').checked === false);
  await sleep(150);
  const fxOff = await page.evaluate(() => window.EBVC.studio.live.engine.fxOn.gain.value);
  check('power switch bypasses the effect', fxOff < 0.05, `fx gain ${fxOff.toFixed(2)}`);
  check('the switch is labeled "Voice effect" and shows Off', (await page.textContent('.topbar .fx-toggle')).replace(/\s+/g, ' ').trim() === 'Voice effect Off');
  await page.click('label:has(#enabled)');
  await page.waitForFunction(() => document.getElementById('fxState').textContent === 'On');
  check('…and On again after flipping it back', true);

  await page.setInputFiles('#soundFile', wav);
  await page.waitForSelector('#trimDlg[open]', { timeout: 5000 });
  check('adding a file opens the trim window first', (await page.textContent('#trimTitle')) === 'Add sound');
  await page.click('#trimSaveBtn');
  await page.waitForSelector('.pad[data-id]', { timeout: 5000 });
  check('adding a sound file creates a pad', (await page.locator('.pad[data-id]').count()) === 1);
  await page.click('.pad[data-id] .hit');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.playing.size === 1, null, { timeout: 3000 });
  check('pressing a pad plays it into the mix', true);
  await page.click('#stopAllBtn');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.playing.size === 0, null, { timeout: 3000 });
  check('Stop all stops sounds', true);

  await page.click('.pad[data-id] .act.edit');
  await page.fill('#soundName', 'Air horn');
  await page.click('#soundKeyField .kbd-rec');
  await page.keyboard.press('h');
  check('the sound editor records a key', (await page.textContent('#soundKeyField .kbd-rec')) === 'H');
  await page.click('#soundForm button[type="submit"]');
  await page.waitForFunction(() => document.querySelector('.pad[data-id] .hit').textContent === 'Air horn');
  await page.waitForSelector('.pad[data-id] .key');
  check('sound can be renamed and given a key', (await page.textContent('.pad[data-id] .key')) === 'H');
  await page.keyboard.press('h');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.playing.size === 1, null, { timeout: 3000 });
  check('pressing the key plays the sound', true);

  const soundInfo = (index) => page.evaluate(async (i) => {
    const E = window.EBVC;
    const { sounds } = await E.loadState();
    const s = sounds[i];
    const raw = await E.store.get(`sound:${s.id}`);
    const buf = await E.studio.decodeFile(await E.loadSoundData(s.id));
    const d = buf.getChannelData(0);
    let sum = 0;
    for (let k = 0; k < d.length; k++) sum += d[k] * d[k];
    return { id: s.id, name: s.name, key: s.key, mime: raw[`sound:${s.id}`].mime, duration: buf.duration, rms: Math.sqrt(sum / d.length), count: sounds.length };
  }, index);

  // Crop a new file: drag the start handle to 1/3 (0.5 s of 1.5 s), type the end time.
  await page.setInputFiles('#soundFile', wav);
  await page.waitForSelector('#trimDlg[open]');
  const box = await page.locator('#trimCanvas').boundingBox();
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  const dragged = Number(await page.inputValue('#trimStart'));
  check('dragging the waveform handle moves the start', Math.abs(dragged - 0.5) < 0.03, `start ${dragged}s`);
  await page.fill('#trimStart', '0.5');
  await page.press('#trimStart', 'Tab');
  await page.fill('#trimEnd', '1');
  await page.press('#trimEnd', 'Tab');
  check('length readout follows the selection', (await page.textContent('#trimLength')).startsWith('0:00.50'), await page.textContent('#trimLength'));
  await page.click('#trimPlayBtn');
  await sleep(150);
  check('Play previews the selection', (await page.textContent('#trimPlayBtn')) === 'Stop');
  await page.fill('#trimName', 'Cropped');
  await page.click('#trimSaveBtn');
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 2);
  const cropped = await soundInfo(1);
  check('the saved sound is only the cropped part', Math.abs(cropped.duration - 0.5) < 0.02 && cropped.mime === 'audio/wav',
    `${cropped.duration.toFixed(3)}s ${cropped.mime}`);

  // Re-trim an existing sound (keeps its name and key).
  await page.click('.pad[data-id] .act.edit');
  await page.click('#trimSoundBtn');
  await page.waitForSelector('#trimDlg[open]');
  check('existing sounds can be trimmed', (await page.textContent('#trimTitle')) === 'Trim sound');
  await page.fill('#trimEnd', '0.3');
  await page.press('#trimEnd', 'Tab');
  await page.click('#trimSaveBtn');
  await page.waitForFunction(() => document.querySelector('.pad[data-id] .hit').title === 'Play Air horn' && document.querySelectorAll('.pad[data-id]').length === 2);
  await sleep(200);
  const retrimmed = await soundInfo(0);
  check('re-trimmed sound is shorter and keeps its name and key',
    Math.abs(retrimmed.duration - 0.3) < 0.02 && retrimmed.name === 'Air horn' && retrimmed.key === 'H',
    `${retrimmed.duration.toFixed(3)}s, ${retrimmed.name}, key ${retrimmed.key}`);

  // Video → audio: record a short WebM (picture + 500 Hz tone) in the page, then add it.
  const webm = await page.evaluate(async () => {
    const ac = new AudioContext();
    const osc = ac.createOscillator();
    osc.frequency.value = 500;
    const dest = ac.createMediaStreamDestination();
    osc.connect(dest);
    osc.start();
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const g = canvas.getContext('2d');
    const iv = setInterval(() => { g.fillStyle = `hsl(${Math.random() * 360} 60% 50%)`; g.fillRect(0, 0, 64, 64); }, 50);
    const stream = new MediaStream([...canvas.captureStream(15).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start();
    await new Promise((r) => setTimeout(r, 1500));
    rec.stop();
    await done;
    clearInterval(iv);
    ac.close();
    return window.EBVC.bufferToBase64(await new Blob(chunks).arrayBuffer());
  });
  await page.setInputFiles('#soundFile', { name: 'funny-clip.webm', mimeType: 'video/webm', buffer: Buffer.from(webm, 'base64') });
  await page.waitForSelector('#trimDlg[open]', { timeout: 8000 });
  check('a video file opens as "Add sound from video"', (await page.textContent('#trimTitle')) === 'Add sound from video');
  if (SHOTS) {
    await sleep(200);
    await page.screenshot({ path: path.join(SHOTS, 'trim.png') });
  }
  await page.click('#trimSaveBtn');
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 3, null, { timeout: 5000 });
  const fromVideo = await soundInfo(2);
  check('the video is converted to an audio-only sound', fromVideo.mime === 'audio/wav' && fromVideo.duration > 1 && fromVideo.rms > 0.05 && fromVideo.name === 'funny clip',
    `${fromVideo.duration.toFixed(2)}s, rms ${fromVideo.rms.toFixed(2)}, “${fromVideo.name}”`);

  await page.setInputFiles('#soundFile', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await sleep(300);
  check('non-audio files are refused', (await page.locator('.pad[data-id]').count()) === 3 && !(await page.locator('#trimDlg[open]').count()));

  // Rename + remove (right-click opens the editor; the ⋯ button is always visible).
  const cropPad = page.locator('.pad[data-id]', { has: page.locator('.hit', { hasText: 'Cropped' }) });
  const editBtn = cropPad.locator('.act.edit');
  const removeBtn = cropPad.locator('.act.remove');
  const actionsOpacity = () => cropPad.locator('.pad-actions').evaluate((b) => Number(getComputedStyle(b).opacity));
  await page.mouse.move(5, 5);
  await sleep(250);
  const hidden = await actionsOpacity();
  await cropPad.hover();
  await sleep(250);
  const shown = await actionsOpacity();
  const cover = shown === 1 ? '' : await cropPad.evaluate((p) => { const r = p.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return `${r.y.toFixed(0)}/${innerHeight} top element: ${e ? `${e.tagName}#${e.id}.${e.className}` : 'none'}`; });
  check('Edit/Remove stay hidden until you hover a sound', hidden === 0 && shown === 1, `opacity ${hidden} → ${shown} ${cover}`);
  check('…and are labeled and easy to press when shown',
    (await editBtn.textContent()) === 'Edit' && (await removeBtn.textContent()) === 'Remove' && (await editBtn.boundingBox()).height >= 30);
  const voiceTools = page.locator('.voice:has(.name:text-is("Deep")) .voice-tools');
  await page.mouse.move(5, 5);
  await sleep(250);
  const vHidden = await voiceTools.evaluate((b) => Number(getComputedStyle(b).opacity));
  await page.hover('.voice:has(.name:text-is("Deep"))');
  await sleep(250);
  const vShown = await voiceTools.evaluate((b) => Number(getComputedStyle(b).opacity));
  check('voice edit button only shows on hover', vHidden === 0 && vShown === 1, `opacity ${vHidden} → ${vShown}`);
  await cropPad.click({ button: 'right' });
  await page.waitForSelector('#soundDlg[open]');
  check('right-clicking a sound opens rename/remove', (await page.inputValue('#soundName')) === 'Cropped');
  await page.fill('#soundName', 'Boom');
  await page.click('#soundForm button[type="submit"]');
  await page.waitForFunction(() => [...document.querySelectorAll('.pad .hit')].some((b) => b.textContent === 'Boom'));
  check('renaming a sound updates its pad', true);
  page.once('dialog', (d) => d.dismiss());
  await page.locator('.pad[data-id]', { has: page.locator('.hit', { hasText: 'Boom' }) }).locator('.act.remove').click();
  await sleep(200);
  check('cancelling Remove keeps the sound', (await page.locator('.pad[data-id]').count()) === 3);
  page.once('dialog', (d) => d.accept());
  await page.locator('.pad[data-id]', { has: page.locator('.hit', { hasText: 'Boom' }) }).locator('.act.remove').click();
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 2);
  const leftover = await page.evaluate(async () => Object.keys(await window.EBVC.store.get(null)).filter((k) => k.startsWith('sound:')).length);
  check('removing a sound deletes the pad and its audio', leftover === 2, `${leftover} stored sounds`);

  await page.click('#newVoiceBtn');
  await page.fill('#voiceName', 'Test Goblin');
  await page.evaluate(() => {
    const s = document.getElementById('p_pitch');
    s.value = 6;
    s.dispatchEvent(new Event('input'));
  });
  const preview = await page.evaluate(() => window.EBVC.studio.live.engine.chain.voice.pitch);
  check('voice editor previews changes live', preview === 6, `pitch ${preview}`);
  await page.click('#saveVoiceBtn');
  await page.waitForFunction(() => document.querySelector('.voice.active .name')?.textContent.startsWith('Test Goblin'));
  check('saving creates a custom voice and selects it', true);

  const code = await page.evaluate(() => {
    return window.EBVC.studio.shareCode({ ...window.EBVC.VOICE_DEFAULTS, name: 'Shared Bot', robot: 0.6, pitch: -3 });
  });
  check('share code is generated', code.startsWith('EBVC1:'));
  await page.evaluate((c) => window.EBVC.studio.importVoices(c), code);
  await page.waitForFunction(() => document.querySelector('.voice.active .name')?.textContent.startsWith('Shared Bot'));
  check('share code imports as a new (pinned) voice', (await customCount()) === 2 && (await page.locator('#voices .voice:has(.name:text-is("Shared Bot"))').count()) === 1);
  await page.evaluate((c) => window.EBVC.studio.importVoices(`junk ${c.slice(0, 10)}`), code);
  check('bad share codes are rejected gracefully', (await customCount()) === 2);
  const parsed = await page.evaluate(() => [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://youtube.com/shorts/abcDEF12345',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x',
    'https://example.com/watch?v=dQw4w9WgXcQ',
    'not a link',
  ].map((u) => window.EBVC.studio.parseYouTube(u)));
  check('YouTube links are recognised (watch, youtu.be, shorts, mobile, music)',
    parsed[0].id === 'dQw4w9WgXcQ' && parsed[0].start === 42 && parsed[1].id === 'dQw4w9WgXcQ' && parsed[2].id === 'abcDEF12345'
    && parsed[3].id === 'dQw4w9WgXcQ' && parsed[4].id === 'dQw4w9WgXcQ' && parsed[5] === null && parsed[6] === null);
  await page.click('#ytBtn');
  check('without the extension, From YouTube explains it needs the extension',
    (await page.isVisible('#ytNote')) && (await page.isDisabled('#ytOpenBtn')));
  await page.keyboard.press('Escape');
  check('built-in voices have no Remove button', (await page.locator('.voice:has(.name:text-is("Robot")) .remove').count()) === 0);
  page.once('dialog', (d) => d.accept());
  await page.click('.voice:has(.name:text-is("Shared Bot")) .remove');
  await page.waitForFunction(() => !document.querySelector('#voices .voice[data-voice] .name') || ![...document.querySelectorAll('#voices .voice .name')].some((x) => x.textContent === 'Shared Bot'));
  check('custom voices have a Remove button that works', (await page.textContent('.voice.active .name')) === 'Natural');

  // ---------- Settings: shortcuts ----------
  console.log('\nSettings');
  const getSettings = () => page.evaluate(async () => (await window.EBVC.loadState()).settings);
  await page.click('#settingsBtn');
  await page.waitForSelector('#settingsDlg[open]');
  const rows = await page.locator('#tabShortcuts .set-row').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  check('Settings lists the in-tab shortcuts with their keys',
    rows.length === 8 && rows[0].startsWith('Voice effect on/off') && rows[0].includes('Shift + V') && rows.some((r) => r.startsWith('Stop all sounds') && r.includes('Esc'))
    && rows.some((r) => r.startsWith('Mute / unmute mic') && r.includes('Shift + M')), rows.join(' | '));
  check('Settings lists each sound\'s key', (await page.locator('#soundShortcuts .set-row').count()) === 2
    && (await page.locator('#soundShortcuts .set-row', { hasText: 'Air horn' }).innerText()).includes('H'));
  check('the hosted site explains browser-wide shortcuts need the extension', await page.isVisible('#noExtensionShortcuts'));
  check('the app links to the project on GitHub', (await page.getAttribute('#githubLink', 'href')) === 'https://github.com/michaeljierjian/EasyBrowserVoiceChanger');

  await page.click('#tabShortcuts [data-action="nextVoice"] .kbd-rec');
  check('clicking a shortcut waits for keys', (await page.textContent('#tabShortcuts [data-action="nextVoice"] .kbd-rec')) === 'Press keys…');
  await page.keyboard.press('Shift+K');
  await page.waitForFunction(async () => (await window.EBVC.loadState()).settings.shortcuts.nextVoice === 'Shift+K');
  check('a new shortcut is saved', true);
  await page.waitForSelector('#tabShortcuts [data-action="nextVoice"] button:has-text("Reset")');
  check('changed shortcuts get a Reset button', true);

  await page.click('#tabShortcuts [data-action="startStop"] .kbd-rec');
  await page.keyboard.press('Escape');
  check('Esc cancels without closing Settings', (await page.locator('#settingsDlg[open]').count()) === 1
    && (await getSettings()).shortcuts.startStop === '');

  // Conflict: give Air horn's key to "Previous voice".
  await page.click('#tabShortcuts [data-action="prevVoice"] .kbd-rec');
  await page.keyboard.press('h');
  await page.waitForFunction(async () => (await window.EBVC.loadState()).settings.shortcuts.prevVoice === 'H');
  const hornKey = await page.evaluate(async () => (await window.EBVC.loadState()).sounds.find((x) => x.name === 'Air horn').key);
  check('using a key that\'s taken moves it (and says so)', hornKey === '' && (await page.textContent('#toast')).includes('was used for'), `horn key "${hornKey}"`);

  await page.click('#soundShortcuts .set-row:has-text("Air horn") .kbd-rec');
  await page.keyboard.press('Control+1');
  await page.waitForFunction(async () => (await window.EBVC.loadState()).sounds.find((x) => x.name === 'Air horn').key === 'Ctrl+1');
  check('sound keys can be changed in Settings (combos too)', true);

  await page.click('#settingsTabs button[data-tab="audio"]');
  check('Audio settings hold the microphone switches', await page.isVisible('label:has(#noiseSuppression)'));
  await page.click('#settingsDlg .dlg-foot button:has-text("Done")');

  const before = (await getSettings()).voiceId;
  await page.keyboard.press('Shift+K');
  await page.waitForFunction((v) => window.EBVC.loadState().then((st) => st.settings.voiceId !== v), before);
  check('the new "Next voice" shortcut works', true);
  const fx = (await getSettings()).enabled;
  await page.keyboard.press('Shift+V');
  await page.waitForFunction((v) => window.EBVC.loadState().then((st) => st.settings.enabled === !v), fx);
  check('Shift+V turns the voice effect on/off', true);
  await page.keyboard.press('Shift+V');
  await page.keyboard.press('Control+1');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.playing.size === 1, null, { timeout: 3000 });
  check('a sound plays from its combo key', true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.playing.size === 0, null, { timeout: 3000 });
  check('Esc stops sounds', true);

  // ---------- Settings: backup ----------
  await page.evaluate(() => window.EBVC.studio.openSettings('backup'));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#backupBtn')]);
  const backupPath = path.join(os.tmpdir(), 'ebvc-backup-test.json');
  await dl.saveAs(backupPath);
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  check('Download a backup saves voices, sounds (with audio) and settings',
    backup.format === 'ebvc-backup' && backup.sounds.length === 2 && backup.sounds.every((x) => x.data && x.data.length > 100)
    && backup.customVoices.length >= 1 && backup.settings.shortcuts.nextVoice === 'Shift+K');
  page.once('dialog', (d) => d.accept());
  await page.click('#deleteAllBtn');
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 0);
  check('Delete everything clears sounds and voices',
    (await customCount()) === 0 && (await page.locator('#voices .voice').count()) === P && (await getSettings()).shortcuts.nextVoice === 'Shift+N');
  page.once('dialog', (d) => d.accept());
  await page.setInputFiles('#restoreFile', backupPath);
  await page.waitForFunction(() => document.querySelectorAll('.pad[data-id]').length === 2);
  check('Restore brings everything back',
    (await customCount()) === backup.customVoices.length && (await getSettings()).shortcuts.nextVoice === 'Shift+K');
  if (SHOTS) {
    await page.evaluate(() => window.EBVC.studio.openSettings('shortcuts'));
    await sleep(200);
    await page.screenshot({ path: path.join(SHOTS, 'settings.png') });
  }
  await page.keyboard.press('Escape');

  // ---------- Voice library ----------
  console.log('\nVoice library');
  await page.click('#libraryBtn');
  await page.waitForSelector('#libraryDlg[open] #libraryGrid .voice');
  const libAll = await page.locator('#libraryGrid .voice').count();
  check('the library lists every voice, grouped by category', libAll === N + (await customCount()) && (await page.locator('#libraryGrid .lib-group').count()) >= 7, `${libAll} voices`);
  await page.click('#libraryCats .chip:has-text("Scary")');
  const scary = await page.locator('#libraryGrid .voice .name').allTextContents();
  check('category chips filter the library', scary.includes('Demon') && scary.includes('Ghost') && !scary.includes('Robot'), scary.join(', '));
  await page.click('#libraryCats .chip:has-text("All")');
  await page.fill('#librarySearch', 'tune');
  const found = await page.locator('#libraryGrid .voice .name').allTextContents();
  check('searching the library finds voices', found.includes('Hard Tune') && found.length <= 4, found.join(', '));
  await page.fill('#librarySearch', '');
  await page.locator('#libraryGrid .voice:has(.name:text-is("Giant")) .pin').click({ force: true });
  await page.waitForFunction(() => [...document.querySelectorAll('#voices .voice .name')].some((x) => x.textContent === 'Giant'));
  check('pinning a voice puts it on the home screen', true);
  await page.locator('#libraryGrid .voice:has(.name:text-is("Giant")) .pick').click();
  await page.waitForFunction(() => window.EBVC.studio.live.engine.chain.voice.pitch === -7);
  check('clicking a voice in the library uses it', true);
  await page.locator('#libraryGrid .voice:has(.name:text-is("Giant")) .pin').click({ force: true });
  await page.keyboard.press('Escape');
  await sleep(300);
  const pinsNow = (await getSettings()).pinnedVoices;
  check('unpinning removes it from the home screen (it stays while it\'s the current voice)', !pinsNow.includes('giant')
    && (await page.locator('#voices .voice.active:has(.name:text-is("Giant"))').count()) === 1);
  const vBefore = (await getSettings()).voiceId;
  await page.click('#randomVoiceBtn');
  await page.waitForFunction((v) => window.EBVC.loadState().then((st) => st.settings.voiceId !== v), vBefore);
  check('Random picks a different voice', true);
  await page.locator('#voices .voice:has(.name:text-is("Natural")) .pick').click();

  // ---------- Mute & test ----------
  console.log('\nMic');
  await page.click('#muteBtn');
  await page.waitForFunction(() => document.getElementById('muteBtn').classList.contains('muted'));
  await sleep(200);
  check('Mute mic silences your voice and says so', (await page.evaluate(() => window.EBVC.studio.live.engine.voiceVol.gain.value)) < 0.01
    && (await page.textContent('#statusText')).includes('Muted'));
  await page.keyboard.press('Shift+M');
  await page.waitForFunction(() => !document.getElementById('muteBtn').classList.contains('muted'));
  check('Shift+M unmutes', true);
  await page.click('#testVoiceBtn');
  await page.waitForFunction(() => document.getElementById('testVoiceBtn').textContent.startsWith('Talk now'));
  check('Test my voice records you…', true);
  await page.waitForFunction(() => document.getElementById('testVoiceBtn').textContent === 'Playing back…', null, { timeout: 8000 });
  check('…and plays it back', true);
  await page.waitForFunction(() => document.getElementById('testVoiceBtn').textContent === 'Test my voice', null, { timeout: 10000 });

  check('the Studio uses the smooth pitch shifter', await page.evaluate(() => window.EBVC.studio.live.engine.chain.usesWorklet));
  await page.locator('#voices .voice:has(.name:text-is("Hard Tune")) .pick').click();
  await page.waitForSelector('#tuneStatus:not([hidden])', { timeout: 4000 });
  check('a live autotune readout shows what it hears', (await page.textContent('#tuneStatus')).startsWith('Autotune:'), await page.textContent('#tuneStatus'));
  check('Hard Tune uses the real autotune', await page.evaluate(() => window.EBVC.studio.live.engine.chain.usesAutotuner));
  check('the real autotune answers a health check', await page.evaluate(async () => {
    const s = await window.EBVC.studio.live.engine.chain.autotuneStats();
    return !!s && Number.isFinite(s.loud) && Number.isFinite(s.tuned);
  }));
  check('an autotune voice offers "Hear what autotune does"', await page.isVisible('#tuneDemoBtn'));
  await page.click('#tuneDemoBtn');
  await page.waitForFunction(() => document.getElementById('tuneDemoBtn').textContent.startsWith('■'), null, { timeout: 8000 });
  check('…which plays the example', true);
  await page.click('#tuneDemoBtn');
  await page.waitForFunction(() => document.getElementById('tuneDemoBtn').textContent.startsWith('▶'), null, { timeout: 4000 });
  check('…and can be stopped', true);
  await page.evaluate(() => window.EBVC.studio.openSettings('audio'));
  await page.click('label:has(#smoothPitch)');
  await page.waitForFunction(() => window.EBVC.studio.live.running && window.EBVC.studio.live.engine && !window.EBVC.studio.live.engine.chain.usesWorklet, null, { timeout: 8000 });
  check('turning off "Smooth pitch shifter" switches to the basic one', true);
  await page.click('label:has(#smoothPitch)');
  await page.waitForFunction(() => window.EBVC.studio.live.running && window.EBVC.studio.live.engine && window.EBVC.studio.live.engine.chain.usesWorklet, null, { timeout: 8000 });
  await page.keyboard.press('Escape');
  await page.locator('#voices .voice:has(.name:text-is("Natural")) .pick').click();
  await sleep(100);
  const musicGain = await page.evaluate(() => window.EBVC.studio.live.engine.musicVol.gain.value);
  check('music sits under your voice (quieter by default)', musicGain < 0.25, `music gain ${musicGain.toFixed(2)}`);
  await page.click('label:has(#musicToCall)');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.musicToCall.gain.value < 0.01);
  check('"Send music to the call" off keeps music out of the call…', true);
  check('…while you still hear it', await page.evaluate(() => window.EBVC.studio.live.engine.fxSend.gain.value > 0.5));
  await page.click('label:has(#musicToCall)');

  // ---------- Backgrounds ----------
  console.log('\nBackgrounds');
  const bgs = await page.evaluate(() => {
    const E = window.EBVC;
    const ctx = new OfflineAudioContext(2, 1, 48000);
    return E.BACKGROUNDS.filter((b) => b.id !== 'none').map((b) => {
      const t0 = performance.now();
      const buf = E.makeBackground(ctx, b.id);
      const d = buf.getChannelData(0);
      let sum = 0;
      let peak = 0;
      let ok = true;
      for (let i = 0; i < d.length; i++) { if (!Number.isFinite(d[i])) ok = false; sum += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); }
      const seam = Math.abs(d[d.length - 1] - d[0]);
      return { id: b.id, ok, rms: Math.sqrt(sum / d.length), peak, secs: buf.duration, ms: performance.now() - t0, seam };
    });
  });
  const badBg = bgs.filter((b) => !b.ok || b.rms < 0.02 || b.rms > 0.08 || b.peak > 0.61 || b.secs < 7 || b.seam > 0.3);
  check(`all ${bgs.length} backgrounds generate clean, seamless loops`, badBg.length === 0, badBg.map((b) => `${b.id} rms ${b.rms.toFixed(3)} peak ${b.peak.toFixed(2)} seam ${b.seam.toFixed(2)}`).join(', '));
  check('…quickly', bgs.every((b) => b.ms < 1500), bgs.map((b) => `${b.id} ${Math.round(b.ms)}ms`).join(' '));
  await page.click('#bgGrid [data-bg="rain"]');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.bg.id === 'rain' && !!window.EBVC.studio.live.engine.bg.src);
  check('choosing a background plays it under your voice', true);
  await page.click('#bgGrid [data-bg="cafe"]');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.bg.id === 'cafe');
  await page.click('#bgGrid [data-bg="none"]');
  await page.waitForFunction(() => window.EBVC.studio.live.engine.bg.id === 'none' && !window.EBVC.studio.live.engine.bg.src);
  check('switching and turning backgrounds off works', (await page.getAttribute('#bgGrid [data-bg="none"]', 'aria-checked')) === 'true');

  // ---------- Ducking & loudness ----------
  await page.click('label:has(#duckMusic)');
  await page.waitForFunction(() => !!window.EBVC.studio.live.engine.duckTimer);
  let minDuck = 1;
  for (let i = 0; i < 40; i++) {
    minDuck = Math.min(minDuck, await page.evaluate(() => window.EBVC.studio.live.engine.duck.gain.value));
    await sleep(60);
  }
  check('"Lower music while I talk" turns the music down when you speak', minDuck < 0.6, `music gain dipped to ${minDuck.toFixed(2)}`);
  await page.click('label:has(#duckMusic)');
  const lv = await page.evaluate(() => {
    const E = window.EBVC;
    const ctx = new OfflineAudioContext(1, 1, 48000);
    const mk = (amp) => { const b = ctx.createBuffer(1, 48000, 48000); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = amp * Math.sin(i / 7); return b; };
    const quiet = mk(0.02); const loud = mk(0.9);
    return { q: 0.02 * E.soundLevelGain(quiet), l: 0.9 * E.soundLevelGain(loud) };
  });
  check('"Even out sound volumes" brings quiet and loud sounds closer together', lv.l / lv.q < 3, `quiet → ${lv.q.toFixed(3)}, loud → ${lv.l.toFixed(3)}`);

  // ---------- Sound modes, categories ----------
  console.log('\nSoundboard extras');
  const editSound = async (name, fn) => {
    await page.locator('.pad[data-id]', { has: page.locator('.hit', { hasText: name }) }).locator('.act.edit').dispatchEvent('click');
    await page.waitForSelector('#soundDlg[open]');
    await fn();
    await page.click('#soundForm button[type="submit"]');
    await sleep(250);
  };
  const playing = () => page.evaluate(() => window.EBVC.studio.live.engine.playing.size);
  const clipName = (await page.locator('.pad[data-id] .hit').allTextContents()).find((n) => n !== 'Air horn');
  await editSound(clipName, () => page.selectOption('#soundMode', 'toggle'));
  await page.locator('.pad .hit', { hasText: clipName }).click();
  await page.waitForFunction(() => window.EBVC.studio.live.engine.playing.size === 1);
  await page.locator('.pad .hit', { hasText: clipName }).click();
  await sleep(200);
  check('"Stop it" mode: pressing a playing sound stops it', (await playing()) === 0);
  await editSound(clipName, async () => { await page.selectOption('#soundMode', 'overlap'); });
  await page.locator('.pad .hit', { hasText: clipName }).click();
  await page.waitForFunction(() => window.EBVC.studio.live.engine.playing.size === 1);
  await page.locator('.pad .hit', { hasText: clipName }).click();
  await sleep(150);
  check('"Play another copy on top" mode stacks copies', await page.evaluate(() => [...window.EBVC.studio.live.engine.extra.values()].some((x) => x.size >= 1)));
  await page.keyboard.press('Escape');
  await editSound('Air horn', async () => { await page.click('label:has(#soundLoop)'); await page.selectOption('#soundTarget', 'me'); await page.fill('#soundCat', 'Memes'); });
  check('loop and "only me" show on the pad', (await page.locator('.pad:has(.hit:text-is("Air horn")) .flags').textContent()).includes('↻')
    && (await page.locator('.pad:has(.hit:text-is("Air horn")) .flags').textContent()).includes('🎧'));
  await page.locator('.pad .hit', { hasText: 'Air horn' }).click();
  await sleep(900);
  check('a looping sound keeps playing past its end', (await playing()) === 1);
  await page.locator('.pad .hit', { hasText: 'Air horn' }).click();
  await sleep(200);
  check('…until you press it again', (await playing()) === 0);
  check('categories appear as filters above the soundboard', (await page.isVisible('#soundToolbar')) && (await page.locator('#soundCats .chip').allTextContents()).includes('Memes'));
  await page.click('#soundCats .chip:has-text("Memes")');
  check('…and filter the sounds', (await page.locator('.pad[data-id]').count()) === 1);
  await page.click('#soundCats .chip:has-text("All")');
  await page.fill('#soundSearch', 'horn');
  check('searching sounds works', (await page.locator('.pad[data-id]').count()) === 1);
  await page.fill('#soundSearch', '');

  // ---------- Record a sound ----------
  const padsBeforeRec = await page.locator('.pad[data-id]').count();
  await page.click('#recordBtn');
  await page.waitForSelector('#recordDlg[open]');
  check('Record uses your voice with the effect by default (so you can test autotune)', (await page.inputValue('#recordSource')) === 'fx');
  await page.click('#recordToggle');
  await page.waitForFunction(() => document.getElementById('recordLabel').textContent === 'Stop');
  await sleep(1500);
  await page.click('#recordToggle');
  await page.waitForSelector('#trimDlg[open]', { timeout: 8000 });
  check('Record captures your mic and opens it in the trim window', (await page.textContent('#trimTitle')) === 'Add recorded sound');
  const [recDl] = await Promise.all([page.waitForEvent('download'), page.click('#trimDownloadBtn')]);
  const recPath = await recDl.path();
  const recHead = fs.readFileSync(recPath).subarray(0, 12).toString('latin1');
  check('your recording can be downloaded (as a WAV file)', recDl.suggestedFilename() === 'My recording.wav' && recHead.startsWith('RIFF') && recHead.endsWith('WAVE') && fs.statSync(recPath).size > 10000,
    `${recDl.suggestedFilename()} ${fs.statSync(recPath).size} bytes`);
  await page.click('#trimSaveBtn');
  await page.waitForFunction((n) => document.querySelectorAll('.pad[data-id]').length === n + 1, padsBeforeRec);
  check('…then adds it to the soundboard', true);
  const recId = await page.evaluate(() => [...document.querySelectorAll('.pad[data-id]')].pop().dataset.id);
  await page.evaluate((id) => window.EBVC.studio.openSoundEditor(id), recId);
  await page.waitForSelector('#soundDlg[open]');
  const [sndDl] = await Promise.all([page.waitForEvent('download'), page.click('#downloadSoundBtn')]);
  check('any saved sound can be downloaded from its Edit window', /\.wav$/.test(sndDl.suggestedFilename()) && fs.statSync(await sndDl.path()).size > 10000, sndDl.suggestedFilename());
  await page.click('#soundDlg button[data-close]:has-text("Cancel")');

  // ---------- Free sound library ----------
  const sfx = await page.evaluate(async () => {
    const E = window.EBVC;
    const out = [];
    for (const x of E.SFX) {
      const b = await E.renderSfx(x.id);
      const d = b.getChannelData(0);
      let sum = 0; let peak = 0; let ok = true;
      for (let i = 0; i < d.length; i++) { if (!Number.isFinite(d[i])) ok = false; sum += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); }
      out.push({ id: x.id, ok, rms: Math.sqrt(sum / d.length), peak, dur: b.duration });
    }
    return out;
  });
  const badSfx = sfx.filter((x) => !x.ok || x.rms < 0.01 || x.peak > 1.001 || x.dur < 0.5);
  check(`all ${sfx.length} free sounds render cleanly`, sfx.length >= 16 && badSfx.length === 0, badSfx.map((x) => `${x.id} rms ${x.rms.toFixed(3)} peak ${x.peak.toFixed(2)}`).join(', '));
  const padsBeforeSfx = await page.locator('.pad[data-id]').count();
  await page.click('#sfxBtn');
  await page.waitForSelector('#sfxDlg[open] .sfx-item');
  await page.click('#sfxList .sfx-item[data-sfx="laser"] button:has-text("Play")');
  await page.click('#sfxList .sfx-item[data-sfx="airhorn"] button:has-text("Add")');
  await page.waitForSelector('#sfxList .sfx-item[data-sfx="airhorn"] .added');
  check('a free sound can be previewed and added', (await page.locator('.pad[data-id]').count()) === padsBeforeSfx + 1);
  await page.click('#sfxAddAll');
  await page.waitForFunction((n) => document.querySelectorAll('.pad[data-id]').length === n, padsBeforeSfx + sfx.length);
  check('"Add all" adds the whole library (once)', (await page.isDisabled('#sfxAddAll')) && (await page.locator('#soundCats .chip').allTextContents()).includes('Starter'));
  await page.click('#sfxDlg .dlg-foot button:has-text("Done")');
  await page.click('#soundCats .chip:has-text("Starter")');
  await page.locator('.pad .hit', { hasText: 'Ba-dum-tss' }).click();
  await page.waitForFunction(() => window.EBVC.studio.live.engine.playing.size >= 1);
  check('free sounds play into the mix', true);
  await page.keyboard.press('Escape');
  await page.click('#soundCats .chip:has-text("All")');

  // ---------- Redesign: layout, hero, visualizer, appearance ----------
  console.log('\nLook & feel');
  await page.locator('#voices .voice:has(.name:text-is("Demon")) .pick').click();
  await page.waitForFunction(() => document.getElementById('heroVoice').textContent === 'Demon');
  check('the "Now speaking" panel shows the current voice', (await page.textContent('#heroDesc')).includes('grit'));
  check('voice cards carry their category color and icon', await page.locator('#voices .voice:has(.name:text-is("Demon"))').evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--hue').trim() === '352' && !!el.querySelector('.vicon svg')));
  await page.evaluate(() => document.getElementById('sec-backgrounds').scrollIntoView({ behavior: 'instant' }));
  await sleep(400);
  check('the side menu highlights the section you\'re looking at', (await page.textContent('.nav .nav-item.active')).trim() === 'Backgrounds');
  const navResults = [];
  for (const sec of ['sec-mix', 'sec-devices', 'sec-sounds', 'sec-backgrounds', 'sec-voices']) {
    await page.click(`.nav .nav-item[data-sec="${sec}"]`);
    await sleep(1300);
    navResults.push(await page.evaluate((id) => ({ id, lit: document.querySelector('.nav .nav-item.active').dataset.sec, top: Math.round(document.getElementById(id).getBoundingClientRect().top) }), sec));
  }
  const navBad = navResults.filter((r) => r.lit !== r.id || Math.abs(r.top - 76) > 6);
  check('every side menu item scrolls to its section and lights up (even the last ones)', navBad.length === 0,
    navBad.map((r) => `${r.id}: lit ${r.lit}, top ${r.top}`).join(', '));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await sleep(400);
  const vizInk = await page.evaluate(() => {
    const c = document.getElementById('viz');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let ink = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 40) ink++;
    return ink / (c.width * c.height);
  });
  check('the live visualizer draws your voice', vizInk > 0.05, `${Math.round(vizInk * 100)}% of the strip lit`);
  await page.evaluate(() => window.EBVC.studio.openSettings('appearance'));
  await page.click('#themeSeg button[data-theme="light"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  check('theme can be switched to light', await page.evaluate(() => getComputedStyle(document.body).backgroundColor !== 'rgb(8, 8, 12)'));
  await page.click('#themeSeg button[data-theme="dark"]');
  await page.click('label:has(#animations)');
  await page.waitForFunction(() => document.documentElement.dataset.motion === 'off');
  check('animations can be turned off', true);
  await page.click('label:has(#animations)');
  await page.click('label:has(#compactView)');
  await page.waitForFunction(() => document.body.classList.contains('compact'));
  await page.click('#settingsDlg .dlg-foot button:has-text("Done")');
  check('compact view keeps just voices and the soundboard', !(await page.isVisible('.rail')) && !(await page.isVisible('#sec-devices')) && (await page.isVisible('#pads')));
  await page.click('#compactBtn');
  await page.waitForFunction(() => !document.body.classList.contains('compact'));
  check('the compact button switches back', await page.isVisible('.rail'));
  await page.locator('#voices .voice:has(.name:text-is("Natural")) .pick').click();

  // ---------- Voice keys & hold ----------
  console.log('\nMore shortcuts');
  await page.evaluate(() => window.EBVC.studio.openSettings('shortcuts'));
  await page.click('#voiceShortcuts [data-voice="demon"] .kbd-rec');
  await page.keyboard.press('Shift+D');
  await page.waitForFunction(async () => (await window.EBVC.loadState()).settings.voiceKeys.demon === 'Shift+D');
  await page.click('#tabShortcuts [data-action="holdEffect"] .kbd-rec');
  await page.keyboard.press('Alt+H');
  await page.waitForFunction(async () => (await window.EBVC.loadState()).settings.shortcuts.holdEffect === 'Alt+H');
  await page.click('#settingsDlg .dlg-foot button:has-text("Done")');
  await page.keyboard.press('Shift+D');
  await page.waitForFunction(() => window.EBVC.loadState().then((st) => st.settings.voiceId === 'demon'));
  check('a voice key switches straight to that voice', true);
  await sleep(200);
  const fxIdle = await page.evaluate(() => window.EBVC.studio.live.engine.fxOn.gain.value);
  await page.keyboard.down('Alt');
  await page.keyboard.down('h');
  await sleep(250);
  const fxHeld = await page.evaluate(() => window.EBVC.studio.live.engine.fxOn.gain.value);
  await page.keyboard.up('h');
  await page.keyboard.up('Alt');
  await sleep(250);
  const fxAfter = await page.evaluate(() => window.EBVC.studio.live.engine.fxOn.gain.value);
  check('hold-for-effect: the effect is only on while the key is held', fxIdle < 0.05 && fxHeld > 0.95 && fxAfter < 0.05, `${fxIdle.toFixed(2)} → ${fxHeld.toFixed(2)} → ${fxAfter.toFixed(2)}`);
  await page.evaluate(() => window.EBVC.updateSettings({ shortcuts: { ...window.EBVC.DEFAULT_SETTINGS.shortcuts } }));

  // ---------- Voice activity ----------
  console.log('\nVoice activity');
  await page.locator('#sec-mix').scrollIntoViewIfNeeded();
  await page.click('label:has(#voiceGate)');
  await page.waitForSelector('#gateBox:not([hidden])');
  // Controlled test: room noise, then talking, typing and desk taps, fed into a voice changer.
  const gateSeen = await page.evaluate(async () => {
    const E = window.EBVC; const ctx = new AudioContext(); await ctx.resume(); await E.loadPitchWorklet(ctx);
    const eng = new E.Engine(ctx); const sr = ctx.sampleRate;
    let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const total = sr * 9; const buf = ctx.createBuffer(1, total, sr); const x = buf.getChannelData(0);
    for (let i = 0; i < total; i++) x[i] = (rnd() * 2 - 1) * 0.0015; // room noise
    const voice = (a, secs) => { let ph = 0, y = 0; for (let i = 0; i < sr * secs; i++) { ph += 120 / sr; const saw = 2 * (ph % 1) - 1; y += (saw - y) * 0.15; x[a + i] += (y * 0.7 + saw * 0.3) * 0.08; } };
    const click = (a) => { let lp = 0; for (let i = 0; i < sr * 0.05; i++) { const n = rnd() * 2 - 1; lp += (n - lp) * 0.6; x[a + i] += (n - lp) * 0.3 * Math.exp(-i / (sr * 0.012)); } };
    const tap = (a) => { for (let i = 0; i < sr * 0.3; i++) { const t = i / sr; x[a + i] += 0.35 * Math.exp(-t / 0.06) * Math.sin(2 * Math.PI * 110 * t); } };
    const phases = [['talk', 2, 2.6], ['quiet', 3.2, 3.5], ['typing', 3.6, 5.0], ['taps', 5.2, 6.8], ['talk', 7.0, 7.6]];
    voice(2 * sr, 0.6); voice(7 * sr, 0.6);
    for (let t = 3.6; t < 5; t += 0.1 + rnd() * 0.08) click(Math.floor(t * sr));
    for (const t of [5.3, 5.9, 6.5]) tap(Math.floor(t * sr));
    eng.apply({ ...E.DEFAULT_SETTINGS, voiceGate: true }, E.VOICE_DEFAULTS);
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(eng.micIn);
    const t0 = ctx.currentTime + 0.1; src.start(t0);
    const res = {};
    while (ctx.currentTime < t0 + 8) {
      await new Promise((r) => setTimeout(r, 20));
      const t = ctx.currentTime - t0;
      for (const [name, a, b] of phases) {
        if (t > a + 0.15 && t < b) { res[name] = res[name] || [0, 0]; res[name][1]++; if (eng.gateState.open) res[name][0]++; }
      }
    }
    const out = { worklet: eng.gateWired };
    for (const k of Object.keys(res)) out[k] = Math.round((100 * res[k][0]) / res[k][1]);
    eng.dispose(); await ctx.close();
    return out;
  });
  check('"Only send my voice while I talk" opens for your voice and closes when you stop', gateSeen.worklet && gateSeen.talk > 85 && gateSeen.quiet < 10, JSON.stringify(gateSeen));
  check('…and ignores typing and desk taps (like Discord)', gateSeen.typing < 10 && gateSeen.taps < 10, `typing ${gateSeen.typing}% open, taps ${gateSeen.taps}% open`);
  check('…with a live level meter', (await page.textContent('#gateState')).length > 0 && (await page.getAttribute('#gateLevel', 'style') || '').includes('width'));
  await page.click('label.gate-auto');
  await page.waitForFunction(() => !document.getElementById('voiceGateThreshold').disabled, null, { timeout: 4000 }).catch(() => {});
  check('switching off Automatic lets you set the sensitivity', !(await page.isDisabled('#voiceGateThreshold')) && (await page.evaluate(async () => (await window.EBVC.loadState()).settings.voiceGateAuto)) === false);
  await page.evaluate(() => { const i = document.getElementById('voiceGateThreshold'); i.value = '-20'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); });
  await page.waitForFunction(() => window.EBVC.studio.live.engine.gateState.threshold === -20, null, { timeout: 3000 });
  check('…and the engine uses it', (await page.textContent('#voiceGateThreshold + output')) === '-20 dB');
  await page.evaluate(() => window.EBVC.updateSettings({ voiceGate: false, voiceGateAuto: true, voiceGateThreshold: -45 }));
  await page.waitForFunction(() => window.EBVC.studio.live.engine.gate.gain.value > 0.95 && !window.EBVC.studio.live.engine.gateTimer);
  check('turning it off sends your voice all the time again', await page.isHidden('#gateBox'));

  // ---------- Music player ----------
  console.log('\nMusic player');
  const songA = path.join(os.tmpdir(), 'ebvc-test-song-a.wav');
  const songB = path.join(os.tmpdir(), 'ebvc-test-song-b.wav');
  writeTestWav(songA, 30, 440);
  writeTestWav(songB, 20, 550);
  const pstate = () => page.evaluate(() => window.EBVC.player.state);
  await page.setInputFiles('#songFile', [songA, songB]);
  await page.waitForFunction(() => window.EBVC.player.state.songs.length === 2, null, { timeout: 15000 });
  let pl = await pstate();
  check('songs can be added to the music player (with a waveform)', pl.songs.every((s) => s.hasWave && s.duration > 19), JSON.stringify(pl.songs.map((s) => [s.name, Math.round(s.duration)])));
  check('…and are listed in the playlist', (await page.locator('#playlist .song').count()) === 2 && (await page.textContent('#playlist .song .song-name')) === 'ebvc-test-song-a');
  check('…and kept in this browser', await page.evaluate(async () => (await window.EBVC.media.get('songs')).length === 2 && !!(await window.EBVC.media.getFile((await window.EBVC.media.get('songs'))[0].id))));
  await page.click('#plPlay');
  await page.waitForFunction(() => window.EBVC.player.state.playing && window.EBVC.player.state.time > 0.3, null, { timeout: 5000 });
  check('Play plays the song', true);
  check('…and while the voice changer is on, it goes into the call too', (await pstate()).routed && (await page.textContent('#npSub')).includes('into the call'));
  await page.evaluate(() => window.EBVC.updateSettings({ micMuted: true }));
  await sleep(700);
  const songOut = await page.evaluate(() => window.EBVC.studio.live.engine.level('out'));
  await page.evaluate(() => window.EBVC.updateSettings({ micMuted: false }));
  check('…you can hear the song on the call', songOut > 0.1, `out level ${songOut.toFixed(2)}`);
  let t0 = (await pstate()).time;
  await page.click('#plFwd');
  let t1 = (await pstate()).time;
  check('forward 10 seconds', t1 - t0 > 9 && t1 - t0 < 11.5, `${t0.toFixed(1)} → ${t1.toFixed(1)}`);
  await page.click('#plBack');
  let t2 = (await pstate()).time;
  check('back 10 seconds', t1 - t2 > 8.5 && t1 - t2 < 11, `${t1.toFixed(1)} → ${t2.toFixed(1)}`);
  await page.locator('#sec-player').scrollIntoViewIfNeeded();
  const wbox = await page.locator('#plWave').boundingBox();
  await page.mouse.click(wbox.x + wbox.width * 0.5, wbox.y + wbox.height / 2);
  t0 = (await pstate()).time;
  check('clicking the waveform jumps there', Math.abs(t0 - 15) < 1.5, `${t0.toFixed(1)}s (wanted 15)`);
  await page.focus('#plWave');
  await page.keyboard.press('ArrowRight');
  t1 = (await pstate()).time;
  check('arrow keys on the waveform skip 5 seconds', t1 - t0 > 4 && t1 - t0 < 6.5, `${t0.toFixed(1)} → ${t1.toFixed(1)}`);
  await page.click('#plPlay');
  await page.waitForFunction(() => !window.EBVC.player.state.playing && document.getElementById('plPlay').getAttribute('aria-label') === 'Play', null, { timeout: 4000 });
  check('Pause pauses it', true);
  await page.click('#plNext');
  await page.waitForFunction(() => window.EBVC.player.state.index === 1 && window.EBVC.player.state.playing, null, { timeout: 5000 });
  check('Next plays the next song', true);
  await page.click('#plPrev');
  await page.waitForFunction(() => window.EBVC.player.state.index === 0, null, { timeout: 5000 });
  check('Previous goes back a song', true);
  await page.selectOption('#plRate', '1.5');
  check('speed can be changed', (await pstate()).prefs.rate === 1.5);
  await page.selectOption('#plRate', '1');
  const loops = [];
  for (let i = 0; i < 3; i++) { await page.click('#plLoop'); loops.push((await pstate()).prefs.loop); }
  check('repeat cycles: this song → off → whole playlist', loops.join(',') === 'one,off,all', loops.join(','));
  await page.click('#plShuffle');
  check('shuffle switches on', (await pstate()).prefs.shuffle && (await page.getAttribute('#plShuffle', 'aria-pressed')) === 'true');
  await page.click('#plShuffle');
  await page.evaluate(() => window.EBVC.updateSettings({ musicToCall: false }));
  await page.waitForFunction(() => document.getElementById('npSub').textContent.includes('Only you'), null, { timeout: 4000 });
  check('with "Send music to the call" off, it says only you hear it', true);
  await page.evaluate(() => window.EBVC.updateSettings({ musicToCall: true }));
  await page.evaluate(() => window.EBVC.studio.stop());
  await sleep(300);
  check('stopping the voice changer keeps the song playing (just for you)', (await pstate()).playing && !(await pstate()).routed);
  await page.evaluate(() => window.EBVC.studio.start());
  await page.waitForFunction(() => window.EBVC.studio.live.running && window.EBVC.player.state.routed, null, { timeout: 8000 });
  check('…and starting it again sends it back into the call', (await pstate()).playing);
  await page.evaluate(() => window.EBVC.player.pause());
  await page.locator('#playlist .song').nth(1).hover();
  await page.click('#playlist .song >> nth=1 >> .song-del');
  await page.waitForFunction(() => window.EBVC.player.state.songs.length === 1 && document.querySelectorAll('#playlist .song').length === 1, null, { timeout: 5000 });
  check('a song can be removed', true);

  // ---------- Your own backgrounds ----------
  console.log('\nYour own backgrounds');
  await page.setInputFiles('#bgFile', songB);
  await page.waitForSelector('#bgGrid .bg-card.custom', { timeout: 10000 });
  const myBg = await page.getAttribute('#bgGrid .bg-card.custom', 'data-bg');
  await page.waitForFunction((id) => { const e = window.EBVC.studio.live.engine; return e.bg.id === id && !!e.bg.src; }, myBg, { timeout: 8000 });
  check('your own sound can be a background (and plays under your voice)', /^custombg_/.test(myBg));
  check('…it is picked straight away', (await page.getAttribute('#bgGrid .bg-card.custom', 'aria-checked')) === 'true');
  await page.click('#bgGrid [data-bg="rain"]');
  await page.click('#bgGrid .bg-card.custom');
  await page.waitForFunction((id) => { const e = window.EBVC.studio.live.engine; return e.bg.id === id && !!e.bg.src; }, myBg, { timeout: 8000 });
  check('…and can be picked again later', true);
  page.once('dialog', (d) => d.accept());
  await page.locator('#bgGrid .bg-card.custom').hover();
  await page.click('#bgGrid .bg-card.custom .bg-del');
  await page.waitForFunction(() => !document.querySelector('#bgGrid .bg-card.custom'), null, { timeout: 5000 });
  check('removing it switches the background off and deletes it', await page.evaluate(async () => {
    const all = await window.EBVC.store.get(null);
    return all.settings.backgroundId === 'none' && !Object.keys(all).some((k) => k.startsWith('bgsound:')) && window.EBVC.studio.live.engine.bg.id === 'none';
  }));

  // ---------- Background picture ----------
  console.log('\nBackground picture');
  await page.evaluate(() => window.EBVC.studio.openSettings('appearance'));
  await page.setInputFiles('#pbFile', path.join(EXT, 'icons/icon-128.png'));
  await page.waitForFunction(() => document.documentElement.dataset.bgimage === 'on', null, { timeout: 8000 });
  check('a picture can be set as the page background', (await page.evaluate(() => getComputedStyle(document.getElementById('pageBgImg')).backgroundImage)).includes('blob:'));
  await page.evaluate(() => { const i = document.getElementById('pageBackgroundDim'); i.value = '0.8'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); });
  await page.waitForFunction(() => getComputedStyle(document.getElementById('pageBg'), '::after').opacity === '0.8');
  check('Dim covers it with the theme colour', true);
  await page.evaluate(() => { const i = document.getElementById('pageBackgroundBlur'); i.value = '10'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); });
  await page.waitForFunction(() => getComputedStyle(document.getElementById('pageBgImg')).filter.includes('blur(10px)'));
  check('Blur softens it', true);
  await page.click('#themeSeg [data-theme="light"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  const lightBg = await page.evaluate(() => ({ on: document.documentElement.dataset.bgimage, surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(), over: getComputedStyle(document.getElementById('pageBg'), '::after').backgroundColor }));
  check('it works with the light theme too', lightBg.on === 'on' && lightBg.surface.startsWith('rgba(255, 255, 255') && lightBg.over === 'rgb(244, 244, 248)', JSON.stringify(lightBg));
  await page.click('#themeSeg [data-theme="dark"]');
  await page.click('#pbRemove');
  await page.waitForFunction(() => document.documentElement.dataset.bgimage === 'off', null, { timeout: 5000 });
  check('Remove takes the picture away', await page.evaluate(async () => !(await window.EBVC.media.getFile('pageBackground'))));
  await page.click('#settingsDlg .dlg-foot button:has-text("Done")');

  // ---------- What's new ----------
  console.log("\nWhat's new");
  await page.evaluate(() => window.EBVC.updateSettings({ lastSeenRelease: '' }));
  await page.waitForSelector('#newsBadge:not([hidden])', { timeout: 4000 });
  check('a "New" badge shows until you open What\'s new', true);
  const appVersion = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).version;
  await page.click('#newsBtn');
  await page.waitForSelector('#newsDlg[open] .release');
  const news = await page.evaluate(async () => {
    const imgs = [...document.querySelectorAll('#newsDlg .release-card img')];
    const loaded = await Promise.all(imgs.map((i) => fetch(i.src).then((r) => r.ok && (r.headers.get('content-type') || '').includes('image')).catch(() => false)));
    return { first: document.querySelector('#newsDlg .release-ver').textContent, releases: document.querySelectorAll('#newsDlg .release').length, imgs: imgs.length, loaded: loaded.every(Boolean) };
  });
  check('What\'s new shows this version first', news.first === `v${appVersion}`, `${news.first} (app ${appVersion})`);
  check('…with pictures', news.imgs >= 4 && news.loaded, `${news.imgs} pictures, all load: ${news.loaded}`);
  check('…and the older releases', news.releases >= 5);
  await page.click('#newsDlg .release-card img >> nth=0');
  check('pictures can be viewed bigger', await page.isVisible('#newsZoom'));
  await page.click('#newsZoom');
  await page.click('#newsDlg .dlg-foot button:has-text("Done")');
  await page.waitForFunction(async () => (await window.EBVC.loadState()).settings.lastSeenRelease === window.EBVC.RELEASES[0].version);
  check('…and the badge goes away once seen', !(await page.isVisible('#newsBadge')));

  if (SHOTS) {
    await page.evaluate(() => window.EBVC.studio.stop());
    await sleep(400);
    await page.screenshot({ path: path.join(SHOTS, 'studio-light.png') });
    await page.emulateMedia({ colorScheme: 'dark' });
    await sleep(400);
    await page.screenshot({ path: path.join(SHOTS, 'studio-dark.png') });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.click('.voice:has(.name:text-is("Demon")) .edit', { force: true });
    await page.screenshot({ path: path.join(SHOTS, 'editor.png') });
    await page.keyboard.press('Escape');
    await page.click('#setupBtn');
    await page.screenshot({ path: path.join(SHOTS, 'setup.png') });
  }
  check('no errors in the Studio', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function updateTests(browser, base) {
  console.log('\nHosted Studio updates');
  const manifestVersion = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).version;
  for (const [label, file, min] of [['Studio', 'studio/studio.html', 8], ['How-to page', 'guide/guide.html', 5]]) {
    const html = fs.readFileSync(path.join(EXT, file), 'utf8');
    const meta = (html.match(/name="ebvc-version" content="([^"]+)"/) || [])[1];
    const tags = [...html.matchAll(/(?:src|href)="[^"]+\?v=([^"]+)"/g)].map((m) => m[1]);
    check(`${label}: version tag matches the extension version`, meta === manifestVersion, `${meta} vs ${manifestVersion}`);
    check(`${label}: every file link carries the current version`, tags.length >= min && tags.every((t) => t === manifestVersion), `${tags.length} links`);
  }

  for (const [label, file] of [['main link', 'index.html'], ['Studio link', 'extension/studio/studio.html'], ['How-to link', 'extension/guide/guide.html']]) {
    const page = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const img = (page.match(/property="og:image" content="[^"]*\/([^"/?]+)(?:\?[^"]*)?"/) || [])[1];
    const ok = ['og:title', 'og:description', 'og:image', 'twitter:card', 'name="description"'].every((t) => page.includes(t))
      && img && fs.existsSync(path.join(ROOT, img));
    check(`${label} shows a preview card when shared (Discord etc.)`, ok, img);
  }

  {
    const gctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const g = await gctx.newPage();
    const gErrors = [];
    watchErrors(g, 'guide', gErrors);
    await g.goto(`${base}/extension/studio/studio.html`);
    const href = await g.getAttribute('#guideLink', 'href');
    await g.goto(new URL(href, g.url()).href);
    await g.waitForSelector('h1');
    check('the Studio links to a How to use page', (await g.textContent('h1')) === 'How to use the voice changer');
    const visible = await g.locator('.os').evaluateAll((els) => els.map((e) => e.offsetParent !== null && e.getBoundingClientRect().height > 0));
    check('all three systems\' setup steps are on the page (no tabs to press)', visible.length === 3 && visible.every(Boolean) && !(await g.locator('#osTabs').count()));
    check('your own system is marked', (await g.locator('.os.mine').count()) === 1 && (await g.locator('.os.mine .yours').isVisible()));
    await g.evaluate(() => document.querySelector('#music').scrollIntoView());
    await sleep(300);
    check('the side menu highlights the section you\'re reading', (await g.textContent('.toc a.active')) === 'Music from other apps');
    await g.evaluate(() => document.querySelector('#mic-linux').scrollIntoView());
    await sleep(300);
    check('…including the system boxes (and their parent section)',
      (await g.textContent('.toc a.active')) === 'Linux' && (await g.textContent('.toc a.parent')) === 'Set up the virtual mic');
    await g.setViewportSize({ width: 390, height: 800 });
    await g.evaluate(() => document.querySelector('#soundboard').scrollIntoView());
    await sleep(300);
    check('on phones, a "You\'re on" menu shows the current section',
      (await g.isVisible('#where')) && (await g.inputValue('#tocSelect')) === '#soundboard');
    if (SHOTS) await g.screenshot({ path: path.join(SHOTS, 'guide-phone.png') });
    await g.setViewportSize({ width: 1280, height: 900 });
    await g.evaluate(() => window.scrollTo(0, 0));
    const guideNav = [];
    for (const id of ['#privacy', '#tips', '#extension', '#music']) {
      await g.click(`.toc a[href="${id}"]`);
      await sleep(1200);
      guideNav.push(await g.evaluate((h) => ({ h, lit: document.querySelector('.toc a.active').getAttribute('href') }), id));
    }
    check('How to use: every side menu item lights up when clicked (even the last ones)', guideNav.every((x) => x.lit === x.h),
      guideNav.filter((x) => x.lit !== x.h).map((x) => `${x.h} → ${x.lit}`).join(', '));
    await g.evaluate(() => window.scrollTo(0, 0));
    const studioHref = await g.getAttribute('.hero .btn.primary', 'href');
    check('the How to use page links back to the voice changer', new URL(studioHref, g.url()).pathname.endsWith('/extension/studio/studio.html'));
    if (SHOTS) {
      await g.screenshot({ path: path.join(SHOTS, 'guide.png') });
      await g.emulateMedia({ colorScheme: 'dark' });
      await g.goto(new URL('#mic', g.url()).href);
      await sleep(300);
      await g.screenshot({ path: path.join(SHOTS, 'guide-dark.png') });
    }
    check('no errors on the How to use page', gErrors.length === 0, gErrors.join(' | '));
    await gctx.close();
  }

  // Up to date: no reload, no banner.
  let ctx = await browser.newContext();
  let page = await ctx.newPage();
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto(`${base}/extension/studio/studio.html`);
  await sleep(1200);
  check('an up-to-date page does not reload', loads === 1 && !(await page.locator('#updateBanner').count()), `${loads} loads`);
  await ctx.close();

  // Out of date: GitHub says there's a newer version → reload once, then never loop.
  ctx = await browser.newContext();
  await ctx.route('**/extension/manifest.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: '9.9.9' }) }));
  page = await ctx.newPage();
  loads = 0; // page loads (counted as navigations: a reload can start before the first load event)
  page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads++; });
  await page.goto(`${base}/extension/studio/studio.html`);
  for (let i = 0; i < 30 && loads < 2; i++) await sleep(200); // a busy machine can take a moment
  await sleep(1500); // …and then it must not reload again
  check('an out-of-date page reloads itself once to get the new version', loads === 2, `${loads} loads`);
  check('…and does not get stuck reloading (offers a button instead)', await page.locator('#updateBanner').isVisible());
  await ctx.close();
}

async function extensionTests(base, wav) {
  console.log('\nExtension (website mode)');
  const errors = [];
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ebvc-profile-'));
  const ctx = await chromium.launchPersistentContext(userDir, {
    headless: false,
    viewport: { width: 1200, height: 860 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, ...MEDIA_ARGS],
  });
  let fakeVideo = null; // filled in below with a recorded WebM
  await ctx.route('https://www.youtube.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/clip.webm') return route.fulfill({ contentType: 'video/webm', body: fakeVideo });
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Funny Cat Video - YouTube</title><link rel="icon" href="data:,">
        <h1 class="ytd-watch-metadata">Funny Cat Video</h1>
        <div id="movie_player" class="html5-video-player"><video class="html5-main-video" src="/clip.webm" loop muted autoplay playsinline></video></div>`,
    });
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 10000 });
  const id = new URL(sw.url()).host;
  check('extension loads (background service worker running)', !!id);

  await sleep(800);
  const welcome = ctx.pages().find((p) => p.url().includes('/studio/studio.html'));
  check('first install opens the Studio with the setup guide', !!welcome);

  const call = await ctx.newPage();
  watchErrors(call, 'call page', errors);
  await call.goto(`${base}/tests/fixtures/call.html`);
  const info = await call.evaluate(() => window.startCall());
  const sessions = () => call.evaluate(() => (window.EBVC && window.EBVC.__sessions ? window.EBVC.__sessions.size : -1));
  check('website mode takes over the page\'s mic', (await sessions()) === 1);
  check('the site still sees the real mic name/settings', !!info.label && !!info.settings.deviceId, info.label);
  let maxLevel = 0;
  for (let i = 0; i < 30; i++) {
    maxLevel = Math.max(maxLevel, await call.evaluate(() => window.callLevel()));
    await sleep(70);
  }
  check('the site receives processed audio', maxLevel > 0.005, `rms ${maxLevel.toFixed(3)}`);

  const popup = await ctx.newPage();
  watchErrors(popup, 'popup', errors);
  await popup.goto(`chrome-extension://${id}/popup/popup.html`);
  await popup.waitForSelector('.chip');
  await popup.click('.chip:has-text("Chipmunk")');
  await call.waitForFunction(() => [...window.EBVC.__sessions][0].engine.chain.voice.pitch === 9, null, { timeout: 4000 });
  check('picking a voice in the popup changes the call instantly', true);
  await popup.click('#muteBtn');
  await call.waitForFunction(() => [...window.EBVC.__sessions][0].engine.voiceVol.gain.value < 0.01, null, { timeout: 4000 });
  check('Mute in the popup mutes your voice on the call', true);
  await popup.click('#muteBtn');
  await call.waitForFunction(() => [...window.EBVC.__sessions][0].engine.voiceVol.gain.value > 0.5, null, { timeout: 4000 });
  await popup.selectOption('#bgSelect', 'ocean');
  await call.waitForFunction(() => { const e = [...window.EBVC.__sessions][0].engine; return e.bg.id === 'ocean' && !!e.bg.src; }, null, { timeout: 6000 });
  check('a background picked in the popup plays on the call', true);
  await popup.selectOption('#bgSelect', 'none');
  await call.waitForFunction(() => [...window.EBVC.__sessions][0].engine.bg.id === 'none', null, { timeout: 4000 });

  // Add a sound in the extension's Studio, play it from the popup, hear it in the call.
  const studio = await ctx.newPage();
  watchErrors(studio, 'extension studio', errors);
  await studio.goto(`chrome-extension://${id}/studio/studio.html`);
  await studio.waitForSelector('.voice');
  await studio.setInputFiles('#soundFile', wav);
  await studio.waitForSelector('#trimDlg[open]');
  await studio.click('#trimSaveBtn');
  await studio.waitForSelector('.pad[data-id]');
  await popup.reload();
  await popup.waitForSelector('#pads button');
  await popup.click('#pads button');
  await call.waitForFunction(() => [...window.EBVC.__sessions][0].engine.playing.size === 1, null, { timeout: 5000 });
  check('soundboard (from the popup) plays into the call', true);
  await popup.click('#stopBtn');
  await call.waitForFunction(() => [...window.EBVC.__sessions][0].engine.playing.size === 0, null, { timeout: 4000 });
  check('Stop in the popup stops it in the call', true);

  // Your own background sound, uploaded in the Studio, plays on the call too.
  await studio.setInputFiles('#bgFile', wav);
  await studio.waitForSelector('#bgGrid .bg-card.custom', { timeout: 10000 });
  const extBg = await studio.getAttribute('#bgGrid .bg-card.custom', 'data-bg');
  await call.waitForFunction((bgId) => { const e = [...window.EBVC.__sessions][0].engine; return e.bg.id === bgId && !!e.bg.src; }, extBg, { timeout: 8000 });
  check('your own background plays on the call (website mode)', true);
  await popup.reload();
  await popup.waitForSelector('#bgSelect option', { state: 'attached' });
  await popup.waitForFunction((bgId) => !!document.querySelector(`#bgSelect option[value="${bgId}"]`), extBg, { timeout: 4000 });
  check('…and the popup lists it', (await popup.locator(`#bgSelect option[value="${extBg}"]`).count()) === 1);
  await popup.selectOption('#bgSelect', 'none');
  await call.waitForFunction(() => [...window.EBVC.__sessions][0].engine.bg.id === 'none', null, { timeout: 4000 });

  await studio.evaluate(() => window.EBVC.studio.openSettings('shortcuts'));
  await studio.waitForSelector('#browserShortcuts .set-row');
  const cmdRows = await studio.locator('#browserShortcuts .set-row').count();
  check('extension: Settings lists the browser-wide shortcuts', cmdRows >= 13 && (await studio.locator('#browserShortcuts [data-command="toggle-voice"]').innerText()).includes('V'));
  check('extension (Chrome): offers the browser\'s shortcut page to change them', await studio.isVisible('#openBrowserShortcutsBtn'));
  await studio.keyboard.press('Escape');

  console.log('\nFrom YouTube (extension)');
  fakeVideo = Buffer.from(await studio.evaluate(async () => {
    const ac = new AudioContext();
    const osc = ac.createOscillator();
    osc.frequency.value = 440;
    const dest = ac.createMediaStreamDestination();
    osc.connect(dest);
    osc.start();
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const g = canvas.getContext('2d');
    const iv = setInterval(() => { g.fillStyle = `hsl(${Math.random() * 360} 60% 50%)`; g.fillRect(0, 0, 64, 64); }, 50);
    const rec = new MediaRecorder(new MediaStream([...canvas.captureStream(15).getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: 'video/webm;codecs=vp8,opus' });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start();
    await new Promise((r) => setTimeout(r, 3000));
    rec.stop();
    await done;
    clearInterval(iv);
    ac.close();
    return window.EBVC.bufferToBase64(await new Blob(chunks).arrayBuffer());
  }), 'base64');

  const padsBefore = await studio.locator('.pad[data-id]').count();
  await studio.click('#ytBtn');
  check('From YouTube is available in the extension', !(await studio.isVisible('#ytNote')) && !(await studio.isDisabled('#ytOpenBtn')));
  await studio.fill('#ytUrl', 'https://youtu.be/abcdefghijk');
  const [yt] = await Promise.all([ctx.waitForEvent('page'), studio.click('#ytOpenBtn')]);
  watchErrors(yt, 'youtube page', errors);
  await yt.waitForSelector('#ebvc-yt-bar', { timeout: 8000 });
  check('pasting a link opens the video on YouTube', yt.url().startsWith('https://www.youtube.com/watch?v=abcdefghijk'), yt.url());
  check('the Record bar appears on that video', true);
  await yt.evaluate(() => { const v = document.querySelector('video'); v.muted = false; return v.play(); });
  await yt.click('#ebvc-yt-bar >> button.rec');
  await sleep(1600);
  if (SHOTS) {
    const bb = await yt.locator('#ebvc-yt-bar').boundingBox();
    await yt.screenshot({ path: path.join(SHOTS, 'yt-bar.png'), clip: { x: bb.x - 20, y: bb.y - 20, width: bb.width + 40, height: bb.height + 40 } });
  }
  check('Record shows a running timer', /^0:0[1-2] \/ 1:00$/.test(await yt.locator('#ebvc-yt-bar >> .time').textContent()));
  await yt.click('#ebvc-yt-bar >> button.rec');
  await studio.waitForSelector('#trimDlg[open]', { timeout: 8000 });
  check('Stop sends the clip to the Studio\'s trim window', (await studio.textContent('#trimTitle')) === 'Add sound from YouTube');
  check('the clip is named after the video', (await studio.inputValue('#trimName')) === 'Funny Cat Video');
  await studio.click('#trimSaveBtn');
  await studio.waitForFunction((n) => document.querySelectorAll('.pad[data-id]').length === n + 1, padsBefore);
  const ytSound = await studio.evaluate(async () => {
    const E = window.EBVC;
    const { sounds } = await E.loadState();
    const s = sounds[sounds.length - 1];
    const buf = await E.studio.decodeFile(await E.loadSoundData(s.id));
    const d = buf.getChannelData(0);
    let sum = 0;
    for (let k = 0; k < d.length; k++) sum += d[k] * d[k];
    return { name: s.name, duration: buf.duration, rms: Math.sqrt(sum / d.length), left: (await E.store.get('ytClip')).ytClip };
  });
  check('the recorded YouTube sound is on the soundboard with real audio',
    ytSound.name === 'Funny Cat Video' && ytSound.duration > 1 && ytSound.rms > 0.05 && !ytSound.left,
    `${ytSound.duration.toFixed(2)}s, rms ${ytSound.rms.toFixed(2)}`);
  await yt.goto('https://www.youtube.com/watch?v=zzzzzzzzzzz');
  await sleep(1500);
  check('the Record bar does not appear on other videos', !(await yt.locator('#ebvc-yt-bar').count()));
  await yt.close();

  if (SHOTS) {
    await popup.setViewportSize({ width: 340, height: 520 });
    await popup.screenshot({ path: path.join(SHOTS, 'popup.png') });
  }

  await call.evaluate(() => window.endCall());
  await sleep(200);
  check('hanging up releases the real mic', (await sessions()) === 0);

  await popup.evaluate(() => window.EBVC.updateSettings({ websiteMode: false }));
  await call.evaluate(() => window.startCall());
  check('website mode off leaves the mic untouched', (await sessions()) === 0);
  await call.evaluate(() => window.endCall());

  check('no errors in extension pages', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

(async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const wav = path.join(os.tmpdir(), 'ebvc-test-sound.wav');
  writeTestWav(wav);
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

  const browser = await chromium.launch({ args: MEDIA_ARGS });
  try {
    await studioTests(browser, base, wav);
    await updateTests(browser, base);
  } finally {
    await browser.close();
  }
  if (process.env.SKIP_EXTENSION !== '1') await extensionTests(base, wav);

  server.close();
  console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
  process.exit(failures ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
