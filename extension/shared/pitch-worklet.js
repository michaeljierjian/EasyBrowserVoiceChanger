/*
 * Easy Browser Voice Changer — smooth pitch shifter (AudioWorklet, WSOLA-style).
 *
 * One read head plays the voice from a short delay line at the new speed (that's what
 * changes the pitch). Before the head would run out of room, a second head is started a
 * bit further along, at the exact spot where its waveform lines up with the first one
 * (found by cross-correlation), and the two are crossfaded. Because the waves are in step,
 * nothing cancels out, so there's no warble or choppiness at any pitch. When no shift is
 * needed (e.g. autotune is already on the note) no splices happen at all.
 */
class EbvcPitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    const sr = sampleRate;
    this.size = 65536; // power of two, ~1.4 s at 48 kHz
    this.mask = this.size - 1;
    this.buf = new Float32Array(this.size);
    this.w = 0;
    this.jump = Math.round(sr * 0.02); // how far a splice moves the read head
    this.fade = Math.round(sr * 0.012); // crossfade length
    this.search = Math.round(sr * 0.006); // how far to look for the best-matching spot (±)
    this.corrLen = Math.round(sr * 0.008); // how much waveform to compare
    this.dLow = Math.round(sr * 0.006); // keep the delay at least this long (pitching down)
    this.dHigh = this.dLow + this.jump + this.search * 2; // and at most this long (pitching down)
    this.d = this.dLow + this.jump; // active head delay
    this.d2 = 0; // incoming head delay (during a crossfade)
    this.x = 0; // crossfade progress (0 = no crossfade running)
    this.r = 1;
    this.target = 1;
    this.smooth = 1 - Math.exp(-1 / (sr * 0.004)); // ~4 ms glide between control updates
    // Pitch changes arrive as messages (works the same in every browser).
    this.port.onmessage = (e) => {
      const m = e.data || {};
      if (Number.isFinite(m.ratio)) this.target = Math.min(4, Math.max(0.25, m.ratio));
      if (Number.isFinite(m.tc) && m.tc > 0) this.smooth = 1 - Math.exp(-1 / (sr * Math.max(0.002, m.tc)));
      if (m.ping) this.port.postMessage({ pong: true, ratio: this.r });
    };
    this.warm = this.dHigh + this.search * 2 + this.corrLen * 4; // samples to collect before splicing
  }

  read(pos) {
    const { buf, mask } = this;
    let p = pos;
    if (p < 0) p += this.size;
    const i = p | 0;
    const f = p - i;
    const a = buf[i & mask];
    return a + (buf[(i + 1) & mask] - a) * f;
  }

  /** Delay for the incoming head near `wanted` whose waveform best matches the active head. */
  bestMatch(wanted, r) {
    const { w, d, corrLen, search } = this;
    let best = wanted;
    let bestScore = -Infinity;
    const stepR = Math.max(0.5, r);
    for (let off = -search; off <= search; off += 2) {
      const dc = wanted + off;
      if (dc <= corrLen * stepR + 4) continue; // must only read audio we already have
      let xy = 0;
      let yy = 1e-9;
      for (let k = 0; k < corrLen; k += 2) {
        const a = this.read(w - d + k * r);
        const b = this.read(w - dc + k * r);
        xy += a * b;
        yy += b * b;
      }
      const score = xy / Math.sqrt(yy);
      if (score > bestScore) { bestScore = score; best = dc; }
    }
    return best;
  }

  process(inputs, outputs, params) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    const inp = inputs[0] && inputs[0][0];
    const target = this.target;
    const { buf, mask, fade, jump, dLow, dHigh, smooth } = this;
    for (let i = 0; i < out.length; i++) {
      buf[this.w] = inp ? inp[i] : 0;
      if (this.warm > 0) this.warm--;
      this.r += (target - this.r) * smooth;
      const r = this.r;
      const step = 1 - r; // delay grows when pitching down, shrinks when pitching up
      this.d += step;
      if (this.x > 0) this.d2 += step;

      // Start a splice before the active head runs out of room.
      if (this.x === 0 && this.warm === 0) {
        const lowLimit = Math.max(dLow, this.corrLen * Math.max(1, r) + fade * Math.max(0, r - 1) + 8);
        if (r > 1 && this.d < lowLimit) {
          this.d2 = this.bestMatch(this.d + jump, r);
          this.x = 1;
        } else if (r < 1 && this.d > dHigh) {
          this.d2 = this.bestMatch(this.d - jump, r);
          this.x = 1;
        }
      }
      // Safety: never read audio we haven't received yet.
      if (this.d < 1) this.d = 1;

      let y;
      if (this.x > 0) {
        const t = this.x / fade;
        const gIn = 0.5 - 0.5 * Math.cos(Math.PI * t);
        y = this.read(this.w - this.d) * (1 - gIn) + this.read(this.w - this.d2) * gIn;
        this.x++;
        if (this.x > fade) {
          this.d = this.d2;
          this.x = 0;
        }
      } else {
        y = this.read(this.w - this.d);
      }
      out[i] = y;
      this.w = (this.w + 1) & mask;
    }
    return true;
  }
}

registerProcessor('ebvc-pitch', EbvcPitchShifter);

/*
 * Autotune (TD-PSOLA). This is how real autotune works: it finds each individual vibration
 * ("pitch period") of the voice, then rebuilds the voice by laying those vibrations down one
 * after another at exactly the target note's spacing. The voice keeps its own tone, but the
 * pitch comes out perfectly on the note: flat, with clean jumps between notes.
 * Everything (pitch tracking, note choice, resynthesis) runs here in the audio thread.
 */
const SCALES = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 7, 9]];

class EbvcAutotune extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const sr = sampleRate;
    const start = (options && options.processorOptions) || {}; // settings known when it was created
    this.size = 1 << 16;
    this.mask = this.size - 1;
    this.inBuf = new Float32Array(this.size);
    this.outBuf = new Float32Array(this.size);
    this.cover = new Float32Array(this.size); // how much grain coverage each output sample got
    this.lpBuf = new Float32Array(this.size); // smoothed copy of the voice, for consistent pitch marks
    this.lp1 = 0;
    this.lp2 = 0;
    this.lpK = 1 - Math.exp((-2 * Math.PI * 700) / sampleRate);
    this.n = 0; // samples received so far
    this.minF = 70;
    this.maxF = 900;
    this.pMax = Math.ceil(sr / this.minF);
    this.L = 2 * this.pMax + 256; // latency: enough look-ahead for one grain either side
    // Pitch is found on a slimmed-down copy of the voice (~24 kHz), whatever the device's sample rate.
    this.D = Math.max(1, Math.round(sr / 24000));
    this.hop = 128 * this.D;
    this.untilAnalysis = 0;
    this.period = 0; // current input pitch period in samples (0 = no clear pitch)
    this.marks = []; // input pitch marks (sample positions), one per vibration
    this.lastMark = -1;
    this.nextOut = -1; // next output pitch mark
    this.ratio = 1; // smoothed correction ratio (output pitch / input pitch)
    this.mix = 0; // 0 = pass the voice through (no clear pitch), 1 = rebuilt voice
    this.held = null; // note we're snapping to (sticky)
    this.heard = 0; // the note you actually sang (MIDI, with decimals)
    this.reported = null; // last note told to the main thread
    this.reportAt = 0;
    // settings
    this.key = Number.isFinite(start.key) ? start.key | 0 : 0;
    this.scale = Number.isFinite(start.scale) ? start.scale | 0 : 0;
    this.strength = Number.isFinite(start.strength) ? Math.min(1, Math.max(0, start.strength)) : 1; // 1 = instant snap (hard tune)
    this.shift = Number.isFinite(start.shift) ? start.shift : 0; // extra pitch shift in semitones (the voice's own pitch setting)
    this.melody = Number.isFinite(start.melody) ? Math.min(1, Math.max(0, start.melody)) : 0; // Tune melody (0..1)
    // YIN work buffers (decimated by D)
    this.W = 1024;
    this.dec = new Float32Array(this.W);
    this.df = new Float32Array(Math.ceil(this.pMax / this.D) + 2);
    this.port.onmessage = (e) => {
      const m = e.data || {};
      if (Number.isFinite(m.key)) this.key = m.key | 0;
      if (Number.isFinite(m.scale)) this.scale = m.scale | 0;
      if (Number.isFinite(m.strength)) this.strength = Math.min(1, Math.max(0, m.strength));
      if (Number.isFinite(m.shift)) this.shift = m.shift;
      if (Number.isFinite(m.melody)) this.melody = Math.min(1, Math.max(0, m.melody));
      if ('hyst' in m) this.hyst = Number.isFinite(m.hyst) ? m.hyst : null; // tests only
      if (m.ping) this.port.postMessage({ pong: true });
      if (m.stats) { this.port.postMessage({ stats: { loud: this.statLoud, tuned: this.statTuned, changes: this.statChanges } }); this.statLoud = this.statTuned = this.statChanges = 0; }
    };
    this.statLoud = 0; // blocks with voice in them…
    this.statTuned = 0; // …and how many of those came out autotuned
    this.statChanges = 0; // note changes
  }

  /** YIN pitch detection on the most recent audio (decimated by D). Returns period in samples, or 0. */
  detect() {
    const { inBuf, mask, dec, df, W, D } = this;
    const start = this.n - D * W;
    let energy = 0;
    for (let j = 0; j < W; j++) {
      let v = 0;
      for (let k = 0; k < D; k++) v += inBuf[(start + D * j + k) & mask];
      v /= D;
      dec[j] = v;
      energy += v * v;
    }
    if (Math.sqrt(energy / W) < 0.0015) return 0;
    const tauMax = Math.min(df.length - 2, Math.floor(sampleRate / D / this.minF));
    const tauMin = Math.max(2, Math.floor(sampleRate / D / this.maxF));
    const win = W - tauMax;
    let running = 0;
    df[0] = 1;
    for (let t = 1; t <= tauMax; t++) {
      let acc = 0;
      for (let j = 0; j < win; j++) {
        const x = dec[j] - dec[j + t];
        acc += x * x;
      }
      running += acc;
      df[t] = running > 0 ? (acc * t) / running : 1; // cumulative-mean-normalised difference
    }
    // Stricter to start a note, more lenient to keep one going (stops flicking in and out mid-word).
    const threshold = this.period ? 0.32 : 0.15;
    let tau = 0;
    for (let t = tauMin; t < tauMax; t++) {
      if (df[t] < threshold && df[t] <= df[t + 1]) { tau = t; break; }
    }
    if (!tau && this.period) {
      // Keep following the current note if the best match is still near its period.
      const expect = this.period / D;
      let bestT = 0;
      let bestV = Infinity;
      for (let t = Math.max(tauMin, Math.floor(expect * 0.8)); t <= Math.min(tauMax - 1, Math.ceil(expect * 1.25)); t++) {
        if (df[t] < bestV) { bestV = df[t]; bestT = t; }
      }
      if (bestV < 0.45) tau = bestT;
    }
    if (!tau || tau >= tauMax) return 0;
    const a = df[tau - 1], b = df[tau], c = df[tau + 1];
    const den = a - 2 * b + c;
    const t = tau + (den ? (0.5 * (a - c)) / den : 0);
    return D * t;
  }

  /** Strongest peak near `pos` (± range): where one vibration of the voice begins. */
  peakNear(pos, range) {
    const { lpBuf, mask } = this;
    let best = pos;
    let bestV = -Infinity;
    const a = Math.round(pos - range);
    const b = Math.round(pos + range);
    for (let i = a; i <= b; i++) {
      const v = lpBuf[i & mask];
      if (v > bestV) { bestV = v; best = i; }
    }
    return best;
  }

  /**
   * Where the next vibration starts: the spot about one period after `prev` whose waveform best
   * matches the vibration at `prev`. Matching shapes (not just peaks) keeps every rebuilt vibration
   * in step, so the tuned pitch stays clean even on muffled or breathy voices.
   */
  matchNear(prev, P) {
    const { lpBuf, mask } = this;
    const half = Math.floor(P / 2);
    const range = Math.max(2, Math.floor(P * 0.2));
    const guess = Math.round(prev + P);
    const step = P > 200 ? 2 : 1;
    let best = guess;
    let bestV = -Infinity;
    for (let c = guess - range; c <= guess + range; c++) {
      let acc = 0;
      let e = 0;
      for (let j = -half; j < half; j += step) {
        const b = lpBuf[(c + j) & mask];
        acc += lpBuf[(prev + j) & mask] * b;
        e += b * b;
      }
      const v = e > 0 ? acc / Math.sqrt(e) : -Infinity;
      if (v > bestV) { bestV = v; best = c; }
    }
    return best;
  }

  /** Find the vibrations (pitch marks) in the newly received audio. */
  trackMarks() {
    const P = this.period;
    if (!P) {
      this.lastMark = -1;
      return;
    }
    const limit = this.n - P * 0.5; // need a little audio past a mark to place it well
    if (this.lastMark < 0 || this.lastMark < this.n - this.L - 3 * this.pMax) {
      // Voice just started: anchor on a peak, then walk backwards so the whole note is covered.
      let pos = this.peakNear(this.n - 1.5 * P, P * 0.5);
      const back = [];
      let q = pos - P;
      while (q > this.n - this.L - 2 * this.pMax && q > this.n - this.size + 2 * this.pMax) {
        q = this.peakNear(q, P * 0.25);
        back.push(q);
        q -= P;
      }
      for (let i = back.length - 1; i >= 0; i--) this.marks.push({ pos: back[i], period: P });
      this.marks.push({ pos, period: P });
      this.lastMark = pos;
    }
    while (this.lastMark + P * 1.75 <= this.n) {
      const pos = this.matchNear(this.lastMark, P);
      if (pos <= this.lastMark) break;
      this.marks.push({ pos, period: P });
      this.lastMark = pos;
      if (pos > limit) break;
    }
    // forget marks we can no longer use
    const oldest = this.n - this.L - 4 * this.pMax;
    let drop = 0;
    while (drop < this.marks.length && this.marks[drop].pos < oldest) drop++;
    if (drop) this.marks.splice(0, drop);
  }

  nearestMark(t) {
    const m = this.marks;
    let best = null;
    let bestD = Infinity;
    for (let i = m.length - 1; i >= 0; i--) {
      const d = Math.abs(m[i].pos - t);
      if (d < bestD) { bestD = d; best = m[i]; } else if (m[i].pos < t) break;
    }
    return best && bestD < best.period * 1.2 ? best : null;
  }

  targetRatio(period) {
    const f = sampleRate / period;
    const sung = f * Math.pow(2, this.shift / 12);
    const heard = 69 + 12 * Math.log2(sung / 440);
    this.heard = heard;
    // Tune melody: stretch how far your voice moves above and below its usual pitch, so talking turns
    // into big, sing-song jumps between notes. It adapts to you: a steady, even voice is stretched a lot
    // more than a lively one, so everyone gets jumps of a few notes.
    if (!Number.isFinite(this.center)) { this.center = heard; this.spread = 0.1; this.devS = 0; }
    this.center += (heard - this.center) * 0.004; // your usual pitch (follows over a couple of seconds)
    const dev = heard - this.center;
    this.devS += (dev - this.devS) * 0.15; // smoothed, so tiny wobbles don't flick between notes
    this.spread += (dev * dev - this.spread) * 0.006; // how much your pitch usually moves (learns in ~1.5 s)
    const gain = Math.min(8, Math.max(2.5, 3 / Math.max(0.25, Math.sqrt(this.spread))));
    const midi = this.melody > 0.005
      ? heard + Math.max(-3, Math.min(7, this.devS * this.melody * (gain - 1))) // deep dips sound muddy: go up more than down
      : heard;
    const notes = SCALES[this.scale] || SCALES[0];
    let best = Math.round(midi);
    let bestD = Infinity;
    for (let m = Math.floor(midi) - 2; m <= Math.ceil(midi) + 2; m++) {
      if (!notes.includes((((m - this.key) % 12) + 12) % 12)) continue;
      const d = Math.abs(m - midi);
      if (d < bestD) { bestD = d; best = m; }
    }
    // Sticky: only move to a new note once clearly past the halfway point.
    // Hard tune (100%) flips sooner, which gives the classic "warble" between notes.
    const hyst = Number.isFinite(this.hyst) ? this.hyst : this.strength >= 0.999 ? 0.06 : 0.15;
    if (this.held === null || (best !== this.held && Math.abs(midi - this.held) > bestD + hyst)) {
      if (this.held !== null) this.statChanges++;
      this.held = best;
    }
    const target = 440 * Math.pow(2, (this.held - 69) / 12);
    const full = target / f; // exactly on the note (includes the voice's own pitch shift)
    const natural = Math.pow(2, this.shift / 12);
    return natural * Math.pow(full / natural, this.strength); // strength < 1 corrects only partly
  }

  /** Lay down grains (one vibration each) at the target spacing. */
  synthesize(blockEnd) {
    const { inBuf, outBuf, cover, mask } = this;
    const horizon = blockEnd + this.pMax;
    if (this.nextOut < blockEnd - 128) this.nextOut = blockEnd - 128;
    while (this.nextOut < horizon) {
      const t = this.nextOut;
      const mark = this.nearestMark(t);
      if (!mark) {
        this.held = null;
        this.nextOut = t + 64; // no clear pitch here: the voice passes through
        continue;
      }
      const P = Math.round(mark.period);
      const want = this.targetRatio(mark.period);
      // Retune speed: 100% jumps straight to the note; lower glides there.
      const k = this.strength >= 0.999 ? 1 : 0.15 + 0.6 * this.strength;
      this.ratio += (want - this.ratio) * k;
      const Ps = mark.period / this.ratio; // output vibration spacing
      const gain = Math.min(1.6, Ps / mark.period);
      const c = mark.pos;
      const first = Math.max(-P, Math.ceil(blockEnd - 128 - t)); // never write into audio that already played
      for (let j = first; j < P; j++) {
        const w = 0.5 + 0.5 * Math.cos((Math.PI * j) / P); // Hann window, two vibrations wide
        const o = (t + j) & mask;
        outBuf[o] += inBuf[(c + j) & mask] * w * gain;
        cover[o] += w;
      }
      this.nextOut = t + Ps;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    const inp = inputs[0] && inputs[0][0];
    const { inBuf, outBuf, cover, mask } = this;
    const len = out.length;
    for (let i = 0; i < len; i++) {
      const x = inp ? inp[i] : 0;
      inBuf[(this.n + i) & mask] = x;
      this.lp1 += (x - this.lp1) * this.lpK; // two gentle low-pass stages: marks lock onto the
      this.lp2 += (this.lp1 - this.lp2) * this.lpK; // main wave, not on noisy little wiggles
      this.lpBuf[(this.n + i) & mask] = this.lp2;
    }
    this.n += len;
    this.untilAnalysis -= len;
    if (this.untilAnalysis <= 0 && this.n > this.D * this.W + 8) {
      this.untilAnalysis = this.hop;
      let p = this.detect();
      // Bridge a brief dropout (one or two readings) instead of falling back to the raw voice.
      if (!p && this.period && (this.dropouts = (this.dropouts || 0) + 1) <= 2) p = this.period;
      if (p) this.dropouts = 0;
      if (p && this.period) {
        // Ignore a single octave jump (a typical detection glitch).
        const r = p / this.period;
        if ((r > 1.8 && r < 2.2) || (r > 0.45 && r < 0.55)) {
          if (!this.octaveGlitch) { this.octaveGlitch = true; } else { this.period = p; this.octaveGlitch = false; }
        } else {
          this.period = p;
          this.octaveGlitch = false;
        }
      } else {
        this.period = p;
      }
    }
    this.trackMarks();
    const o0 = this.n - this.L - len; // output position (the voice, delayed by the look-ahead)
    this.synthesize(o0 + len);
    // Tell the page which note we're singing on (for the readout and Robot tune): right away when
    // it changes, otherwise a few times a second.
    if (this.held !== this.reported || (this.held !== null && this.n - this.reportAt > sampleRate * 0.03)) {
      this.reported = this.held;
      this.reportAt = this.n;
      this.port.postMessage({ note: this.held, heard: this.heard });
    }
    let level = 0;
    for (let i = 0; i < len; i++) { const x = inBuf[(o0 + i) & mask]; level += x * x; }
    if (level / len > 1e-5) { this.statLoud++; if (this.mix > 0.5) this.statTuned++; }
    for (let i = 0; i < len; i++) {
      const o = (o0 + i) & mask;
      const covered = cover[o] > 0.35 ? 1 : 0;
      this.mix += (covered - this.mix) * 0.004; // ~5 ms crossfade in/out of the rebuilt voice
      out[i] = this.mix * outBuf[o] + (1 - this.mix) * inBuf[o];
      outBuf[o] = 0;
      cover[o] = 0;
    }
    return true;
  }
}

registerProcessor('ebvc-autotune', EbvcAutotune);

/*
 * Voice activity gate ("Only send my voice while I talk"). Like Discord's, it listens for a *voice*,
 * not just for loud sounds: a voice is made of steady, repeating vibrations (pitch), while taps, key
 * clicks and bumps are short, noisy bursts. The mic opens only after a few hundredths of a second of
 * voice-like sound, and a small look-ahead delay means the start of your words isn't cut off.
 * Input 0: the voice to send. Input 1: the raw mic (what it listens to). Output: the gated voice.
 */
const GATE_LOOKAHEAD = 0.06; // seconds

/** Shared voice detector (also used on the main thread when worklets aren't available). */
function voiceLike(dec, W, rate) {
  // Normalised autocorrelation peak in the pitch range of a voice (70-400 Hz).
  let mean = 0;
  for (let j = 0; j < W; j++) mean += dec[j];
  mean /= W;
  for (let j = 0; j < W; j++) dec[j] -= mean;
  const lagMin = Math.floor(rate / 400);
  const lagMax = Math.min(W >> 1, Math.ceil(rate / 70));
  let best = 0;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    let acc = 0;
    let e1 = 0;
    let e2 = 0;
    for (let j = 0; j + lag < W; j++) {
      const a = dec[j];
      const b = dec[j + lag];
      acc += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const r = e1 > 0 && e2 > 0 ? acc / Math.sqrt(e1 * e2) : 0;
    if (r > best) best = r;
  }
  return best;
}

class EbvcGate extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.auto = o.auto !== false;
    this.manual = Number.isFinite(o.threshold) ? o.threshold : -45;
    this.size = 1 << 14;
    this.mask = this.size - 1;
    this.vbuf = new Float32Array(this.size);
    this.dbuf = new Float32Array(this.size);
    this.n = 0;
    this.delay = Math.round(sampleRate * GATE_LOOKAHEAD);
    this.D = Math.max(1, Math.round(sampleRate / 16000)); // listen at ~16 kHz
    this.W = 512; // ~32 ms
    this.dec = new Float32Array(this.W);
    this.hop = Math.round(sampleRate * 0.01);
    this.untilAnalysis = this.hop;
    this.floor = -70;
    this.level = -100;
    this.threshold = -45;
    this.periodic = 0;
    this.voicedRun = 0;
    this.lastVoice = -1e12;
    this.open = false;
    this.gain = 0;
    this.attack = 1 - Math.exp(-1 / (sampleRate * 0.004));
    this.release = 1 - Math.exp(-1 / (sampleRate * 0.06));
    this.untilReport = 0;
    this.port.onmessage = (e) => {
      const m = e.data || {};
      if ('auto' in m) this.auto = m.auto !== false;
      if (Number.isFinite(m.threshold)) this.manual = m.threshold;
      if (m.ping) this.port.postMessage({ pong: true });
    };
  }

  analyse() {
    const { dbuf, mask, D, W, dec } = this;
    const start = this.n - D * W;
    let e = 0;
    for (let j = 0; j < W; j++) {
      let v = 0;
      for (let k = 0; k < D; k++) v += dbuf[(start + D * j + k) & mask];
      v /= D;
      dec[j] = v;
      e += v * v;
    }
    const db = 10 * Math.log10(e / W + 1e-12);
    this.level = db;
    // Level of just the last 10 ms (to tell a steady voice from a hit that dies away).
    let es = 0;
    const hopD = Math.floor(this.hop / D);
    for (let j = W - hopD; j < W; j++) es += dec[j] * dec[j];
    const dbShort = 10 * Math.log10(es / hopD + 1e-12);
    // Background noise: follows quiet moments quickly, creeps up slowly (so talking doesn't count as noise).
    if (db < this.floor) this.floor += (db - this.floor) * 0.3;
    else this.floor += 0.015;
    this.floor = Math.max(-90, Math.min(-25, this.floor));
    this.threshold = this.auto ? Math.max(-65, this.floor + 9) : this.manual;
    this.periodic = db > this.threshold ? voiceLike(dec, W, sampleRate / D) : 0;
    const voiced = this.periodic > 0.6;
    this.voicedRun = voiced ? this.voicedRun + 1 : 0;
    this.runPeak = this.voicedRun <= 1 ? dbShort : Math.max(this.runPeak, dbShort);
    // A voice holds steady; a knock on the desk rings for a moment but dies away straight after the hit.
    const steady = dbShort > this.runPeak - 4;
    // …and only ever fades after the hit, while a word starts by rising or holding.
    const fading = dbShort < (this.prevShort2 ?? -200) - 1;
    this.prevShort2 = this.prevShort1 ?? -200;
    this.prevShort1 = dbShort;
    // Open after 30 ms of steady voice; stay open a little while between words.
    if ((this.voicedRun >= 3 && steady && !fading) || (this.open && voiced)) this.lastVoice = this.n;
    this.open = this.n - this.lastVoice < sampleRate * 0.4;
  }

  process(inputs, outputs) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    const v = inputs[0] && inputs[0][0];
    const d = (inputs[1] && inputs[1][0]) || v;
    const { vbuf, dbuf, mask } = this;
    const len = out.length;
    for (let i = 0; i < len; i++) {
      vbuf[(this.n + i) & mask] = v ? v[i] : 0;
      dbuf[(this.n + i) & mask] = d ? d[i] : 0;
    }
    this.n += len;
    this.untilAnalysis -= len;
    if (this.untilAnalysis <= 0) {
      this.untilAnalysis += this.hop;
      this.analyse();
    }
    const target = this.open ? 1 : 0;
    const base = this.n - len - this.delay;
    for (let i = 0; i < len; i++) {
      this.gain += (target - this.gain) * (target > this.gain ? this.attack : this.release);
      out[i] = vbuf[(base + i) & mask] * this.gain;
    }
    this.untilReport -= len;
    if (this.untilReport <= 0) {
      this.untilReport = Math.round(sampleRate * 0.05);
      this.port.postMessage({ gate: { level: this.level, threshold: this.threshold, open: this.open, floor: this.floor, periodic: this.periodic } });
    }
    return true;
  }
}

registerProcessor('ebvc-gate', EbvcGate);
