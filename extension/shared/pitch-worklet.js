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
