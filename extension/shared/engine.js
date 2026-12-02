/*
 * Easy Browser Voice Changer — audio engine.
 *
 * Built only from native Web Audio nodes (no AudioWorklet, no WASM). That keeps it
 * light on CPU, low-latency, and lets the exact same code run inside any website
 * (worklets can be blocked by a site's Content-Security-Policy; native nodes can't).
 *
 * Signal flow:
 *   mic ─► voice chain (pitch → robot → metal → grit → tone → wobble → echo/reverb) ─┐
 *   mic ─► dry (when the effect is switched off) ──────────────────────────────────────┤► voice vol ─┐
 *   music ─► music vol ──────────────────────────────────────────────────────────────────────────────┤► limiter ─► output stream
 *   soundboard ─► sounds vol ────────────────────────────────────────────────────────────────────────┘
 *   (+ an optional "monitor" mix to your own speakers/headphones)
 */
(() => {
  'use strict';
  const E = (globalThis.EBVC = globalThis.EBVC || {});
  if (E.Engine) return;

  const SMOOTH = 0.025; // seconds, for click-free parameter changes

  const ramp = (ctx, param, value, tc = SMOOTH) => {
    param.cancelScheduledValues(ctx.currentTime);
    param.setTargetAtTime(value, ctx.currentTime, tc);
  };
  const makeGain = (ctx, value = 1) => {
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  };

  /**
   * Delay-line pitch shifter: two delay lines whose delay time sweeps like a sawtooth
   * (changing delay = changing playback speed = changing pitch), crossfaded so the
   * jump at the end of each sweep is never heard. Runs entirely on native nodes.
   */
  function createPitchShifter(ctx) {
    const CYCLE = 0.1; // seconds per sweep
    const BASE = 0.004; // minimum delay
    const len = Math.max(128, Math.round(CYCLE * ctx.sampleRate));
    const saw = ctx.createBuffer(1, len, ctx.sampleRate);
    const win = ctx.createBuffer(1, len, ctx.sampleRate);
    const sawData = saw.getChannelData(0);
    const winData = win.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const phase = i / len;
      sawData[i] = phase;
      winData[i] = Math.sin(Math.PI * phase) ** 2; // two of these, half a cycle apart, sum to 1
    }
    const cycle = len / ctx.sampleRate;

    const input = makeGain(ctx);
    const output = makeGain(ctx);
    const sources = [];
    const lines = [0, 0.5].map((offset) => {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = BASE;
      const mod = ctx.createBufferSource();
      mod.buffer = saw;
      mod.loop = true;
      const depth = makeGain(ctx, 0);
      const fade = ctx.createBufferSource();
      fade.buffer = win;
      fade.loop = true;
      const vca = makeGain(ctx, 0);
      mod.connect(depth).connect(delay.delayTime);
      fade.connect(vca.gain);
      input.connect(delay).connect(vca).connect(output);
      sources.push([mod, offset * cycle], [fade, offset * cycle]);
      return { delay, depth };
    });
    const t0 = ctx.currentTime + 0.02;
    for (const [src, off] of sources) src.start(t0, off);

    return {
      input,
      output,
      setSemitones(st, tc = SMOOTH) {
        const ratio = Math.pow(2, st / 12);
        const sweep = Math.abs(ratio - 1) * cycle;
        const up = ratio > 1;
        for (const l of lines) {
          // Pitch up: delay shrinks over each cycle. Pitch down: delay grows.
          ramp(ctx, l.delay.delayTime, up ? BASE + sweep : BASE, tc);
          ramp(ctx, l.depth.gain, up ? -sweep : sweep, tc);
        }
      },
      dispose() {
        for (const [src] of sources) {
          try { src.stop(); } catch (_) { /* already stopped */ }
        }
        input.disconnect();
        output.disconnect();
      },
    };
  }

  /*
   * Smooth pitch shifter (AudioWorklet). The page sets E.PITCH_WORKLET_URL and calls
   * E.loadPitchWorklet(ctx) before building engines; if worklets aren't allowed (some
   * websites block them), voice chains fall back to the native shifter above.
   */
  E.loadPitchWorklet = (ctx) => {
    if (!ctx.audioWorklet || !E.PITCH_WORKLET_URL) return Promise.resolve(false);
    if (!ctx.__ebvcPitch) {
      ctx.__ebvcPitch = ctx.audioWorklet.addModule(E.PITCH_WORKLET_URL)
        .then(() => { ctx.__ebvcPitchReady = true; return true; })
        .catch(() => false);
    }
    return ctx.__ebvcPitch;
  };

  function createWorkletShifter(ctx) {
    const node = new AudioWorkletNode(ctx, 'ebvc-pitch', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit',
    });
    return {
      input: node,
      output: node,
      worklet: true,
      node,
      setSemitones(st, tc = SMOOTH) {
        node.port.postMessage({ ratio: Math.pow(2, st / 12), tc });
      },
      /** Resolves true if the shifter answers (it's running), false after `ms`. */
      ping(ms = 800) {
        return new Promise((resolve) => {
          const t = setTimeout(() => resolve(false), ms);
          node.port.onmessage = (e) => { if (e.data && e.data.pong) { clearTimeout(t); resolve(true); } };
          node.port.postMessage({ ping: true });
        });
      },
      dispose() { node.disconnect(); },
    };
  }

  /** Channel vocoder: carrier (sawtooth at a set frequency) shaped by the voice's band envelopes. */
  function createVocoder(ctx, voice) {
    const output = makeGain(ctx, 0);
    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.value = 220;
    const carrier2 = ctx.createOscillator(); // a second, slightly detuned buzz for a fuller sound
    carrier2.type = 'sawtooth';
    carrier2.frequency.value = 220;
    carrier2.detune.value = 7;
    const carrierMix = makeGain(ctx, 0.5);
    carrier.connect(carrierMix);
    carrier2.connect(carrierMix);
    const absCurve = new Float32Array(1025);
    for (let i = 0; i < absCurve.length; i++) absCurve[i] = Math.abs((i / (absCurve.length - 1)) * 2 - 1);
    const BANDS = 14;
    const lo = 140;
    const hi = 6500;
    const nodes = [];
    const links = []; // [from, to] pairs, connected only while Robot tune is in use (saves CPU)
    const sum = makeGain(ctx, 1);
    for (let b = 0; b < BANDS; b++) {
      const f = lo * Math.pow(hi / lo, (b + 0.5) / BANDS);
      const q = 5;
      const an = ctx.createBiquadFilter(); // analysis: how loud the voice is in this band
      an.type = 'bandpass'; an.frequency.value = f; an.Q.value = q;
      const rect = ctx.createWaveShaper(); rect.curve = absCurve;
      const smooth = ctx.createBiquadFilter(); smooth.type = 'lowpass'; smooth.frequency.value = 35; smooth.Q.value = 0.5;
      const boost = makeGain(ctx, 6); // envelopes are small; bring them up
      const vca = makeGain(ctx, 0);
      const syn = ctx.createBiquadFilter(); // synthesis: the same band of the carrier
      syn.type = 'bandpass'; syn.frequency.value = f; syn.Q.value = q;
      an.connect(rect).connect(smooth).connect(boost).connect(vca.gain);
      syn.connect(vca).connect(sum);
      links.push([voice, an], [carrierMix, syn]);
      nodes.push(an, rect, smooth, boost, vca, syn);
    }
    sum.connect(output);
    let active = false;
    carrier.start();
    carrier2.start();
    return {
      output,
      setFrequency(hz, tc = 0.004) {
        carrier.frequency.setTargetAtTime(hz, ctx.currentTime, tc);
        carrier2.frequency.setTargetAtTime(hz, ctx.currentTime, tc);
      },
      setLevel(v) {
        ramp(ctx, output.gain, v);
        const want = v > 0.001;
        if (want !== active) {
          active = want;
          for (const [a, b] of links) { if (want) a.connect(b); else a.disconnect(b); }
        }
      },
      dispose() {
        for (const o of [carrier, carrier2]) { try { o.stop(); } catch (_) { /* done */ } }
        output.disconnect();
        for (const n of nodes) n.disconnect();
      },
    };
  }

  /** Autotune processor (PSOLA, in the worklet): snaps every vibration of the voice onto the note. */
  const tuneSettings = (v) => ({ key: v.autotuneKey, scale: v.autotuneScale, strength: v.autotune, shift: v.pitch, melody: v.tuneMelody || 0 });
  /** The real autotune. `v` = the voice it starts with (so it's right from the very first sound). */
  function createAutotuneNode(ctx, v) {
    const node = new AudioWorkletNode(ctx, 'ebvc-autotune', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit',
      processorOptions: tuneSettings({ ...E.VOICE_DEFAULTS, ...(v || {}) }),
    });
    let onNote = null;
    const statsWaiting = [];
    node.port.onmessage = (e) => {
      const m = e.data || {};
      if ('note' in m && onNote) onNote(m);
      if (m.stats && statsWaiting.length) statsWaiting.shift()(m.stats);
      if (m.pong && pongWaiting) { pongWaiting(true); pongWaiting = null; }
    };
    let pongWaiting = null;
    return {
      node,
      configure(v) {
        node.port.postMessage(tuneSettings(v));
      },
      /** fn({note, heard}) is called with the note the autotune is snapping to (null = no clear pitch). */
      onNote(fn) { onNote = fn; },
      /** Resolves true if the autotune answers (it's running), false after `ms`. */
      ping(ms = 800) {
        return new Promise((resolve) => {
          const t = setTimeout(() => { pongWaiting = null; resolve(false); }, ms);
          pongWaiting = (ok) => { clearTimeout(t); resolve(ok); };
          node.port.postMessage({ ping: true });
        });
      },
      stats() {
        return new Promise((resolve) => {
          statsWaiting.push(resolve);
          node.port.postMessage({ stats: true });
          setTimeout(() => { const i = statsWaiting.indexOf(resolve); if (i >= 0) { statsWaiting.splice(i, 1); resolve(null); } }, 400);
        });
      },
      dispose() { node.disconnect(); },
    };
  }

  function makeImpulse(ctx, seconds) {
    const rate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(rate * seconds));
    const buffer = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp((-6.9 * i) / length); // -60 dB at the end
      }
    }
    return buffer;
  }

  function makeDriveCurve(amount) {
    const drive = 1 + amount * 24;
    const n = 2048;
    const curve = new Float32Array(n);
    const norm = 0.3 / Math.tanh(drive * 0.3); // keep typical speech peaks at roughly the same level
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(drive * x) * norm;
    }
    return curve;
  }

  /** The voice effect itself. `set(voice)` can be called any time; changes glide smoothly. */
  function createVoiceChain(ctx) {
    const nyquist = ctx.sampleRate / 2 - 100;
    const input = makeGain(ctx);
    const output = makeGain(ctx);
    const oscillators = [];

    // 1. Pitch (fully bypassed at 0 so the natural voice stays untouched)
    const shifter = ctx.__ebvcPitchReady ? createWorkletShifter(ctx) : createPitchShifter(ctx);
    const pitchDry = makeGain(ctx, 1);
    const pitchWet = makeGain(ctx, 0);
    const pitchOut = makeGain(ctx, 1); // turned down a little when "Robot tune" is mixed in
    const afterPitch = makeGain(ctx);
    input.connect(pitchDry).connect(pitchOut);
    input.connect(shifter.input);
    shifter.output.connect(pitchWet).connect(pitchOut);
    pitchOut.connect(afterPitch);
    // Real autotune (when the smooth audio scripts are available): rebuilds the voice on the note.
    // The real autotune is made the first time a voice needs it, already set up for that voice.
    const canTune = !!ctx.__ebvcPitchReady;
    let tuner = null;
    const ensureTuner = (v) => {
      if (!tuner && canTune) {
        tuner = createAutotuneNode(ctx, v);
        tuner.onNote(onTunerNote);
      }
      return tuner;
    };
    const tuneWet = makeGain(ctx, 0);
    let tunerConnected = false;

    // 1b. Robot tune: a buzzy tone held exactly on the snapped note, shaped by your voice's tone
    // (a 14-band vocoder). It makes autotune sound unmistakably "autotuned", even on an in-tune voice.
    const vocoder = createVocoder(ctx, input);
    vocoder.output.connect(afterPitch);

    // 2. Robot (ring modulator)
    const ringDry = makeGain(ctx, 1);
    const ringMul = makeGain(ctx, 0);
    const ringWet = makeGain(ctx, 0);
    const ringOsc = ctx.createOscillator();
    ringOsc.frequency.value = 60;
    ringOsc.connect(ringMul.gain);
    oscillators.push(ringOsc);
    const afterRing = makeGain(ctx);
    afterPitch.connect(ringDry).connect(afterRing);
    afterPitch.connect(ringMul).connect(ringWet).connect(afterRing);

    // 3. Metallic (feedback comb filter)
    const combDry = makeGain(ctx, 1);
    const comb = ctx.createDelay(0.1);
    comb.delayTime.value = 1 / 110;
    const combFeedback = makeGain(ctx, 0);
    const combWet = makeGain(ctx, 0);
    const afterMetal = makeGain(ctx);
    afterRing.connect(combDry).connect(afterMetal);
    afterRing.connect(comb);
    comb.connect(combFeedback).connect(comb);
    comb.connect(combWet).connect(afterMetal);

    // 4. Grit (soft-clip distortion)
    const shaper = ctx.createWaveShaper();
    shaper.oversample = '2x';
    afterMetal.connect(shaper);

    // 5. Tone
    const biquad = (type, freq, q) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      if (q) f.Q.value = q;
      return f;
    };
    const lowCut = biquad('highpass', 20, 0.8);
    const highCut = biquad('lowpass', nyquist, 0.8);
    const bass = biquad('lowshelf', 250);
    const treble = biquad('highshelf', 3500);
    shaper.connect(lowCut).connect(highCut).connect(bass).connect(treble);

    // 6. Wobble (two-voice chorus)
    const chorusDry = makeGain(ctx, 1);
    const chorusWet = makeGain(ctx, 0);
    const afterChorus = makeGain(ctx);
    treble.connect(chorusDry).connect(afterChorus);
    for (const [base, rate, depth] of [[0.018, 0.9, 0.0025], [0.026, 0.55, 0.0035]]) {
      const d = ctx.createDelay(0.1);
      d.delayTime.value = base;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const lfoDepth = makeGain(ctx, depth);
      lfo.connect(lfoDepth).connect(d.delayTime);
      oscillators.push(lfo);
      treble.connect(d).connect(chorusWet);
    }
    chorusWet.connect(afterChorus);

    // 7. Space: echo + reverb as parallel sends
    afterChorus.connect(output);
    const echoSend = makeGain(ctx, 0);
    const echoDelay = ctx.createDelay(1.5);
    echoDelay.delayTime.value = 0.25;
    const echoFeedback = makeGain(ctx, 0.35);
    const echoTone = biquad('lowpass', 4500, 0.5);
    afterChorus.connect(echoSend).connect(echoDelay);
    echoDelay.connect(echoTone).connect(echoFeedback).connect(echoDelay);
    echoDelay.connect(output);

    const reverbSend = makeGain(ctx, 0);
    const convolver = ctx.createConvolver();
    afterChorus.connect(reverbSend);
    convolver.connect(output);
    let reverbSize = 0;
    let reverbConnected = false;

    for (const o of oscillators) o.start();

    // Autotune: ~30×/s, find the note being sung and steer the pitch shifter onto the
    // nearest note of the chosen key/scale. Strength = how fast it snaps (100% = robotic).
    const detector = ctx.createAnalyser();
    detector.fftSize = 2048;
    input.connect(detector);
    const detectBuf = new Float32Array(detector.fftSize);
    const realtime = typeof OfflineAudioContext === 'undefined' || !(ctx instanceof OfflineAudioContext);
    let tuneTimer = 0;
    const tuneStatus = { heard: null, note: null, at: 0, ticks: 0 }; // for the live readout
    let lastPitch = 0;
    let tuned = { st: 0, at: 0, applied: null };
    let recent = []; // last pitch readings (one-off glitches are skipped)
    let history = []; // recent (time, pitch) pairs, to see how fast the voice is sliding
    let slopeAvg = 0;
    const TUNE_WINDOW = detectBuf.length; // the full 43 ms window gives the steadiest readings
    const TUNE_LEAD = 0.015; // seconds to look ahead (measurement + control delay)
    let heldNote = null; // the note we're snapping to (sticky, so it doesn't flicker between two notes)
    const tuneTick = () => {
      const v = current;
      if (!v || ctx.state !== 'running') return;
      tuneStatus.ticks++;
      // The real autotune reports its own notes (see tuner.onNote): nothing to do here.
      if (tunerConnected) return;
      detector.getFloatTimeDomainData(detectBuf);
      // Analyse only the most recent ~32 ms, so the reading is as fresh as possible.
      const raw = E.detectPitch(detectBuf.subarray(detectBuf.length - TUNE_WINDOW), ctx.sampleRate);
      if (raw) {
        // Ignore a single reading that jumps far away (a detection glitch), keep real note changes.
        const prev = recent[recent.length - 1];
        if (prev && Math.abs(12 * Math.log2(raw / prev)) > 2 && !(recent.glitch)) { recent.glitch = true; return; }
        recent.glitch = false;
        recent.push(raw);
        if (recent.length > 2) recent.shift();
      } else {
        recent = [];
      }
      const now = ctx.currentTime;
      let f = recent.length ? recent[recent.length - 1] : 0;
      // Your pitch keeps moving while we measure: predict where it is *now* from how fast it's sliding,
      // otherwise every corrected note lands a little sharp (going up) or flat (going down).
      if (f && history.length && now - history[history.length - 1].t < 0.06) {
        const prev = history[history.length - 1];
        const slope = Math.max(-3, Math.min(3, Math.log2(f / prev.f) / Math.max(0.008, now - prev.t))); // octaves per second
        slopeAvg = slopeAvg * 0.5 + slope * 0.5;
        f *= Math.pow(2, slopeAvg * TUNE_LEAD);
      } else {
        slopeAvg = 0;
      }
      if (raw) history.push({ t: now, f: recent[recent.length - 1] });
      else history = [];
      if (history.length > 4) history.shift();
      const tc = 0.004 + (1 - v.autotune) * 0.12; // 100% = instant, robotic snap; lower = gentler glide
      if (f) {
        const sung = f * Math.pow(2, v.pitch / 12);
        const sungMidi = 69 + 12 * Math.log2(sung / 440);
        const nearest = E.nearestNote(sung, v.autotuneKey, v.autotuneScale);
        const nearestMidi = Math.round(69 + 12 * Math.log2(nearest / 440));
        // Only move to a new note once you're clearly past the halfway point.
        if (heldNote === null || (nearestMidi !== heldNote && Math.abs(sungMidi - heldNote) > Math.abs(sungMidi - nearestMidi) + 0.15)) {
          heldNote = nearestMidi;
        }
        const target = 440 * Math.pow(2, (heldNote - 69) / 12);
        tuneStatus.heard = sungMidi;
        tuneStatus.note = heldNote;
        tuneStatus.at = ctx.currentTime;
        const st = Math.max(-12.5, Math.min(12.5, 12 * Math.log2(target / f))); // from the sung note straight to the target
        tuned.at = ctx.currentTime;
        lastPitch = f;
        tuneStatus.shift = v.autotune > 0.005 ? st - v.pitch : 0;
        if (v.tuneRobot > 0.005) vocoder.setFrequency(target, 0.003); // perfectly steady, on the note
        if (!canTune && v.autotune > 0.005 && (tuned.applied === null || Math.abs(st - tuned.applied) > 0.02)) {
          tuned.applied = st;
          shifter.setSemitones(st, tc);
        }
      } else if (lastPitch && ctx.currentTime - tuned.at > 0.3) {
        lastPitch = 0; // no clear note for a moment: relax back to the voice's own pitch
        heldNote = null;
        tuned.applied = null;
        shifter.setSemitones(v.pitch, 0.06);
      }
    };
    // Readout and Robot tune follow exactly the note the real autotune is singing on.
    function onTunerNote({ note, heard }) {
      const v = current;
      if (!v || !tunerConnected || note === null || !Number.isFinite(heard)) return;
      tuneStatus.heard = heard;
      tuneStatus.note = note;
      tuneStatus.at = ctx.currentTime;
      tuneStatus.shift = v.autotune > 0.005 ? note - heard : 0;
      if (v.tuneRobot > 0.005) vocoder.setFrequency(440 * Math.pow(2, (note - 69) / 12), 0.003);
    }
    const setTuning = (on) => {
      if (on && !tuneTimer && realtime) tuneTimer = setInterval(tuneTick, 16);
      if (!on && tuneTimer) {
        clearInterval(tuneTimer);
        tuneTimer = 0;
      }
    };

    let current = null;
    return {
      input,
      output,
      usesWorklet: !!shifter.worklet,
      get usesAutotuner() { return tunerConnected; },
      /** How much of your voice came out autotuned since the last call: {loud, tuned} blocks, or null. */
      autotuneStats: () => (tuner ? tuner.stats() : Promise.resolve(null)),
      checkShifter: async () => {
        const t = ensureTuner(current || E.VOICE_DEFAULTS);
        const answers = await Promise.all([shifter.ping ? shifter.ping() : true, t ? t.ping() : true]);
        return answers.every(Boolean);
      },
      tuneStatus,
      get tuning() { return !!tuneTimer; },
      get voice() { return current; },
      set(voiceIn) {
        const v = { ...E.VOICE_DEFAULTS, ...voiceIn };
        current = v;

        const tuning = v.autotune > 0.005 || v.tuneRobot > 0.005;
        const correcting = v.autotune > 0.005;
        const useTuner = canTune && correcting; // the real autotune does the pitch work itself
        const pitchOn = !useTuner && (Math.abs(v.pitch) >= 0.01 || correcting);
        if (!correcting || !lastPitch || useTuner) shifter.setSemitones(Math.abs(v.pitch) >= 0.01 ? v.pitch : 0);
        setTuning(tuning);
        if (useTuner) ensureTuner(v);
        if (tuner) {
          if (useTuner) tuner.configure(v);
          if (useTuner && !tunerConnected) { input.connect(tuner.node); tuner.node.connect(tuneWet).connect(pitchOut); tunerConnected = true; }
          ramp(ctx, tuneWet.gain, useTuner ? 1 : 0);
          if (!useTuner && tunerConnected) {
            setTimeout(() => { if (tunerConnected && !(current && current.autotune > 0.005)) { input.disconnect(tuner.node); tuner.node.disconnect(); tunerConnected = false; } }, 300);
          }
        }
        vocoder.setLevel(v.tuneRobot * 1.05);
        ramp(ctx, pitchOut.gain, 1 - v.tuneRobot * 0.55);
        ramp(ctx, pitchWet.gain, pitchOn ? 1 : 0);
        ramp(ctx, pitchDry.gain, pitchOn || useTuner ? 0 : 1);

        ramp(ctx, ringOsc.frequency, v.robotFreq);
        ramp(ctx, ringDry.gain, 1 - v.robot);
        ramp(ctx, ringWet.gain, v.robot * 1.6);

        ramp(ctx, combFeedback.gain, v.metal);
        ramp(ctx, combWet.gain, v.metal > 0 ? (1 - v.metal) * 1.4 : 0);
        ramp(ctx, combDry.gain, 1 - v.metal * 0.6);

        shaper.curve = v.distortion > 0.005 ? makeDriveCurve(v.distortion) : null;

        ramp(ctx, lowCut.frequency, Math.min(v.lowCut, nyquist));
        ramp(ctx, highCut.frequency, Math.min(v.highCut, nyquist));
        ramp(ctx, bass.gain, v.bass);
        ramp(ctx, treble.gain, v.treble);

        ramp(ctx, chorusWet.gain, v.chorus * 0.6);
        ramp(ctx, chorusDry.gain, 1 - v.chorus * 0.3);

        ramp(ctx, echoSend.gain, v.echo);
        ramp(ctx, echoDelay.delayTime, v.echoTime);
        ramp(ctx, echoFeedback.gain, v.echoFeedback);

        const wantReverb = v.reverb > 0.005;
        if (wantReverb) {
          const size = Math.round(v.reverbSize * 10) / 10;
          if (size !== reverbSize) {
            convolver.buffer = makeImpulse(ctx, size);
            reverbSize = size;
          }
          if (!reverbConnected) {
            reverbSend.connect(convolver);
            reverbConnected = true;
          }
        } else if (reverbConnected) {
          reverbSend.disconnect(); // saves CPU when no reverb
          reverbConnected = false;
        }
        ramp(ctx, reverbSend.gain, v.reverb * 0.8);

        ramp(ctx, output.gain, E.dbToGain(v.gain));
      },
      dispose() {
        setTuning(false);
        shifter.dispose();
        vocoder.dispose();
        if (tuner) tuner.dispose();
        for (const o of oscillators) {
          try { o.stop(); } catch (_) { /* already stopped */ }
        }
        input.disconnect();
        output.disconnect();
      },
    };
  }

  /* Decoded soundboard sounds, cached per AudioContext. */
  const soundCaches = new WeakMap();
  E.decodeSound = (ctx, key, arrayBuffer) => {
    let cache = soundCaches.get(ctx);
    if (!cache) soundCaches.set(ctx, (cache = new Map()));
    if (!cache.has(key)) {
      const p = ctx.decodeAudioData(arrayBuffer).catch((err) => {
        cache.delete(key);
        throw err;
      });
      cache.set(key, p);
    }
    return cache.get(key);
  };
  E.cachedSound = (ctx, key) => soundCaches.get(ctx)?.get(key) || null;
  E.forgetSound = (ctx, key) => soundCaches.get(ctx)?.delete(key);

  E.createContext = () => {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    return new AC({ latencyHint: 'interactive' });
  };

  /** How voice-like a short stretch of sound is (0..1): the strongest repeat at a voice's pitch (70-400 Hz). */
  function voiceLike(dec, W, rate) {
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

  // Songs are mastered much louder than a speaking voice: at 100% the music sits a bit under your voice.
  const MUSIC_LEVEL = 0.35;

  /** Gain that brings a sound to a typical speaking loudness (so loud memes don't blast). */
  const levelCache = new WeakMap();
  E.soundLevelGain = (buffer) => {
    if (levelCache.has(buffer)) return levelCache.get(buffer);
    const block = Math.max(1, Math.floor(buffer.sampleRate * 0.05));
    let energy = 0;
    let blocks = 0;
    const chans = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c));
    for (let i = 0; i + block <= buffer.length; i += block) {
      let sum = 0;
      for (const d of chans) for (let j = i; j < i + block; j += 2) sum += d[j] * d[j];
      const ms = sum / ((block / 2) * chans.length);
      if (ms > 1e-5) { energy += ms; blocks++; } // ignore near-silence (about -50 dB)
    }
    const rms = blocks ? Math.sqrt(energy / blocks) : 0;
    const target = 0.12; // ≈ -18 dBFS, roughly where a voice sits
    const g = rms > 0 ? Math.min(4, Math.max(0.25, target / rms)) : 1;
    levelCache.set(buffer, g);
    return g;
  };

  /** One live voice changer: mic in, processed stream out (+ music, soundboard, background, monitor). */
  class Engine {
    constructor(ctx) {
      this.ctx = ctx;
      this.onsound = null; // (key, isPlaying) => void
      this.playing = new Map(); // key → newest playing instance
      this.extra = new Map(); // key → older instances still playing ("play over" mode)
      this.micSource = null;
      this.musicSource = null;
      this.settings = { ...E.DEFAULT_SETTINGS };

      this.chain = createVoiceChain(ctx);
      this.micIn = makeGain(ctx);
      this.fxOn = makeGain(ctx, 1);
      this.fxOff = makeGain(ctx, 0);
      this.voiceVol = makeGain(ctx, 1);
      this.musicVol = makeGain(ctx, 0.5);
      this.duck = makeGain(ctx, 1); // lowers the music while you talk
      this.soundVol = makeGain(ctx, 0.8);
      this.soundMe = makeGain(ctx, 0.8); // "only I hear it" sounds
      this.bgVol = makeGain(ctx, 0.3);
      this.master = makeGain(ctx, 1);
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -6;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.2;
      this.dest = ctx.createMediaStreamDestination();

      this.micIn.connect(this.chain.input);
      this.gate = makeGain(ctx, 1); // voice activity: closes while you're not talking
      this.chain.output.connect(this.fxOn).connect(this.gate);
      this.micIn.connect(this.fxOff).connect(this.gate);
      this.gate.connect(this.voiceVol);
      this.gateState = { on: false, open: true, level: -100, floor: -70, threshold: -45, lastVoice: 0 };
      this.gateTimer = 0;
      this.gateNode = null; // the voice-detecting gate (audio worklet), when available
      this.gateWired = false;
      this.voiceVol.connect(this.master);
      this.musicToCall = makeGain(ctx, 1); // "Send music to the call" (you can still hear it yourself)
      this.musicVol.connect(this.duck).connect(this.musicToCall).connect(this.master);
      this.songIn = makeGain(ctx, 0.5 * MUSIC_LEVEL); // songs from the Studio's music player (you hear those directly)
      this.songIn.connect(this.duck);
      this.soundVol.connect(this.master);
      this.bgVol.connect(this.master);
      this.master.connect(this.limiter).connect(this.dest);

      // Monitor = what you hear yourself.
      this.selfSend = makeGain(ctx, 0);
      this.fxSend = makeGain(ctx, 1);
      this.monitor = makeGain(ctx, 0.8);
      this.voiceVol.connect(this.selfSend).connect(this.monitor);
      this.musicVol.connect(this.fxSend);
      this.soundVol.connect(this.fxSend);
      this.bgVol.connect(this.fxSend);
      this.fxSend.connect(this.monitor);
      this.soundMe.connect(this.monitor);
      this.monitorOn = false;

      this.inMeter = ctx.createAnalyser();
      this.inMeter.fftSize = 1024;
      this.outMeter = ctx.createAnalyser();
      this.outMeter.fftSize = 1024;
      this.micIn.connect(this.inMeter);
      this.limiter.connect(this.outMeter);
      this._meterBuf = new Float32Array(1024);

      this.bg = { id: 'none', src: null };
      this.duckTimer = 0;
      this.ducked = false;

      this.chain.set(E.VOICE_DEFAULTS);
    }

    /** The processed audio, ready to hand to a call or a virtual cable. */
    get stream() { return this.dest.stream; }

    setMic(stream) {
      if (this.micSource) this.micSource.disconnect();
      this.micSource = null;
      if (stream && stream.getAudioTracks().length) {
        this.micSource = this.ctx.createMediaStreamSource(stream);
        this.micSource.connect(this.micIn);
      }
    }

    setMusic(stream) {
      if (this.musicSource) this.musicSource.disconnect();
      this.musicSource = null;
      if (stream && stream.getAudioTracks().length) {
        this.musicSource = this.ctx.createMediaStreamSource(stream);
        this.musicSource.connect(this.musicVol);
      }
    }

    setVoice(voice) { this.chain.set(voice); }

    setEnabled(on) {
      ramp(this.ctx, this.fxOn.gain, on ? 1 : 0);
      ramp(this.ctx, this.fxOff.gain, on ? 0 : 1);
    }

    setMonitor(on) {
      if (on === this.monitorOn) return;
      this.monitorOn = on;
      if (on) this.monitor.connect(this.ctx.destination);
      else this.monitor.disconnect();
    }

    /** Looping ambience under your voice ('none' to stop). */
    setBackground(id) {
      if (id === this.bg.id) return;
      if (this.bg.src) {
        const old = this.bg.src;
        try { old.stop(this.ctx.currentTime + 0.3); } catch (_) { /* already stopped */ }
        setTimeout(() => old.disconnect(), 600);
      }
      this.bg = { id, src: null };
      const buffer = E.makeBackground ? E.makeBackground(this.ctx, id) : null;
      if (buffer) {
        this.startBackground(buffer, 1);
        return;
      }
      // Your own background sound (uploaded in the Studio): load and decode it once.
      if (!/^custombg_/.test(id || '')) return;
      const key = `bg:${id}`;
      let pending = E.cachedSound(this.ctx, key);
      if (!pending && E.loadBackgroundData) {
        pending = E.loadBackgroundData(id).then((data) => (data ? E.decodeSound(this.ctx, key, data) : null));
      }
      if (!pending) return;
      pending
        .then((buf) => {
          // Uploaded files can be any loudness: bring them to the same quiet level as the built-in ones.
          if (buf && this.bg.id === id && !this.bg.src) this.startBackground(buf, E.soundLevelGain(buf) * 0.58);
        })
        .catch(() => {});
    }

    startBackground(buffer, level) {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const fade = makeGain(this.ctx, 0);
      src.connect(fade).connect(this.bgVol);
      fade.gain.setTargetAtTime(level, this.ctx.currentTime, 0.15);
      src.start(0, Math.random() * buffer.duration);
      this.bg.src = src;
    }

    /** Lower the music while the mic hears you talking. */
    setDucking(on) {
      const realtime = typeof OfflineAudioContext === 'undefined' || !(this.ctx instanceof OfflineAudioContext);
      if (on && !this.duckTimer && realtime) {
        let lastVoice = 0;
        this.duckTimer = setInterval(() => {
          const talking = !this.settings.micMuted && this.level('in') > 0.42; // ≈ -35 dB
          const now = this.ctx.currentTime;
          if (talking) lastVoice = now;
          const want = talking || now - lastVoice < 0.4; // hold briefly between words
          if (want !== this.ducked) {
            this.ducked = want;
            this.duck.gain.cancelScheduledValues(now);
            this.duck.gain.setTargetAtTime(want ? 0.3 : 1, now, want ? 0.04 : 0.25);
          }
        }, 50);
      }
      if (!on && this.duckTimer) {
        clearInterval(this.duckTimer);
        this.duckTimer = 0;
        this.ducked = false;
        ramp(this.ctx, this.duck.gain, 1);
      }
    }

    /**
     * Voice activity (like Discord's): your voice only goes out while the mic hears you talking.
     * Automatic mode learns your background noise and opens a bit above it.
     */
    setGate(on) {
      const realtime = typeof OfflineAudioContext === 'undefined' || !(this.ctx instanceof OfflineAudioContext);
      const g = this.gateState;
      g.on = !!on;
      const s = this.settings;
      // Preferred: the gate in the audio worklet, which listens for a voice (not just loud sounds).
      if (on && this.ctx.__ebvcPitchReady) {
        if (!this.gateNode) {
          try {
            this.gateNode = new AudioWorkletNode(this.ctx, 'ebvc-gate', {
              numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit',
              processorOptions: { auto: s.voiceGateAuto !== false, threshold: Number(s.voiceGateThreshold ?? -45) },
            });
            this.gateNode.port.onmessage = (e) => { if (e.data && e.data.gate) Object.assign(g, e.data.gate); };
          } catch (_) {
            this.gateNode = null;
          }
        }
        if (this.gateNode) {
          this.gateNode.port.postMessage({ auto: s.voiceGateAuto !== false, threshold: Number(s.voiceGateThreshold ?? -45) });
          if (!this.gateWired) {
            this.gate.disconnect(this.voiceVol);
            this.gate.connect(this.gateNode, 0, 0);
            this.micIn.connect(this.gateNode, 0, 1);
            this.gateNode.connect(this.voiceVol);
            this.gateWired = true;
          }
          if (this.gateTimer) { clearInterval(this.gateTimer); this.gateTimer = 0; }
          ramp(this.ctx, this.gate.gain, 1);
          return;
        }
      }
      if (this.gateWired) {
        this.gate.disconnect(this.gateNode);
        this.micIn.disconnect(this.gateNode);
        this.gateNode.disconnect();
        this.gate.connect(this.voiceVol);
        this.gateWired = false;
        g.open = true;
      }
      // Fallback (no worklets): a simpler gate on the main thread.
      if (on && !this.gateTimer && realtime) {
        const buf = new Float32Array(this.inMeter.fftSize);
        this.gateTimer = setInterval(() => {
          this.inMeter.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          const db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-9);
          g.level = db;
          // Background noise: follows quiet moments quickly, creeps up slowly (so talking doesn't count as noise).
          if (db < g.floor) g.floor += (db - g.floor) * 0.3;
          else g.floor += 0.015;
          g.floor = Math.max(-90, Math.min(-25, g.floor));
          const s = this.settings;
          g.threshold = s.voiceGateAuto !== false ? Math.max(-65, g.floor + 12) : Number(s.voiceGateThreshold ?? -45);
          const now = this.ctx.currentTime;
          // Only a voice opens it: steady, repeating vibrations (taps and key clicks are noisy bursts that fade).
          let periodic = 0;
          if (db > g.threshold) {
            const D = Math.max(1, Math.round(this.ctx.sampleRate / 16000));
            const W = Math.floor(buf.length / D);
            const dec = new Float32Array(W);
            for (let j = 0; j < W; j++) { let v = 0; for (let k = 0; k < D; k++) v += buf[j * D + k]; dec[j] = v / D; }
            periodic = voiceLike(dec, W, this.ctx.sampleRate / D);
          }
          const voiced = periodic > 0.6;
          g.run = voiced ? (g.run || 0) + 1 : 0;
          const fading = db < (g.prev2 ?? -200) - 1;
          g.prev2 = g.prev1 ?? -200;
          g.prev1 = db;
          if ((g.run >= 3 && !fading) || (g.open && voiced)) g.lastVoice = now;
          const open = now - g.lastVoice < 0.4; // stay open briefly between words
          if (open !== g.open) {
            g.open = open;
            this.gate.gain.cancelScheduledValues(now);
            this.gate.gain.setTargetAtTime(open ? 1 : 0, now, open ? 0.005 : 0.06);
          }
        }, 10);
      }
      if (!on && this.gateTimer) {
        clearInterval(this.gateTimer);
        this.gateTimer = 0;
      }
      if (!on) {
        g.open = true;
        ramp(this.ctx, this.gate.gain, 1);
      }
    }

    /** Apply the shared settings object (+ the resolved voice). */
    apply(settings, voice) {
      const s = { ...E.DEFAULT_SETTINGS, ...settings };
      this.settings = s;
      this.setEnabled(!!s.enabled);
      if (voice) this.setVoice(voice);
      ramp(this.ctx, this.voiceVol.gain, s.micMuted ? 0 : s.voiceVolume);
      ramp(this.ctx, this.musicVol.gain, s.musicVolume * MUSIC_LEVEL);
      ramp(this.ctx, this.songIn.gain, s.musicVolume * MUSIC_LEVEL);
      ramp(this.ctx, this.musicToCall.gain, s.musicToCall === false ? 0 : 1);
      ramp(this.ctx, this.soundVol.gain, s.soundVolume);
      ramp(this.ctx, this.soundMe.gain, s.soundVolume);
      ramp(this.ctx, this.bgVol.gain, s.backgroundVolume);
      ramp(this.ctx, this.selfSend.gain, s.hearSelf ? 1 : 0);
      ramp(this.ctx, this.fxSend.gain, s.hearSounds ? 1 : 0);
      ramp(this.ctx, this.monitor.gain, s.monitorVolume);
      this.setBackground(s.backgroundId || 'none');
      this.setDucking(!!s.duckMusic);
      this.setGate(!!s.voiceGate);
    }

    /**
     * Play a soundboard sound. opts: { volume, mode, loop, target }
     *   mode: 'restart' (default) | 'overlap' (play over itself) | 'toggle' (press again to stop)
     *   loop: keep repeating until pressed again    target: 'all' (default) | 'me' (only you hear it)
     * Returns false if the press stopped the sound instead.
     */
    playSound(key, buffer, opts = {}) {
      const o = typeof opts === 'number' ? { volume: opts } : opts;
      const mode = o.mode || 'restart';
      if ((mode === 'toggle' || o.loop) && this.playing.has(key)) {
        this.stopSound(key);
        return false;
      }
      if (mode === 'overlap' && this.playing.has(key)) {
        if (!this.extra.has(key)) this.extra.set(key, new Set());
        this.extra.get(key).add(this.playing.get(key));
      } else {
        this.stopSound(key);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = !!o.loop;
      const level = this.settings.levelSounds === false ? 1 : E.soundLevelGain(buffer);
      const g = makeGain(this.ctx, (o.volume ?? 1) * level);
      src.connect(g).connect(o.target === 'me' ? this.soundMe : this.soundVol);
      const entry = { src, gain: g, startedAt: this.ctx.currentTime, duration: buffer.duration, loop: !!o.loop };
      src.onended = () => {
        g.disconnect();
        const older = this.extra.get(key);
        if (older && older.delete(entry)) return;
        if (this.playing.get(key) === entry) {
          this.playing.delete(key);
          this.onsound?.(key, false);
        }
      };
      this.playing.set(key, entry);
      src.start();
      this.onsound?.(key, true);
      return true;
    }

    stopSound(key) {
      const older = this.extra.get(key);
      if (older) {
        for (const e of older) {
          try { e.src.stop(); } catch (_) { /* done */ }
        }
        this.extra.delete(key);
      }
      const entry = this.playing.get(key);
      if (!entry) return;
      this.playing.delete(key);
      try { entry.src.stop(); } catch (_) { /* not started */ }
      this.onsound?.(key, false);
    }

    stopSounds() {
      for (const key of new Set([...this.playing.keys(), ...this.extra.keys()])) this.stopSound(key);
    }

    /** 0..1 progress of a playing sound, or -1. */
    soundProgress(key) {
      const e = this.playing.get(key);
      if (!e) return -1;
      const t = (this.ctx.currentTime - e.startedAt) / e.duration;
      return e.loop ? t % 1 : Math.min(1, t);
    }

    /** Rough loudness 0..1 for meters. which = 'in' | 'out' */
    level(which = 'out') {
      const a = which === 'in' ? this.inMeter : this.outMeter;
      a.getFloatTimeDomainData(this._meterBuf);
      let sum = 0;
      for (let i = 0; i < this._meterBuf.length; i++) sum += this._meterBuf[i] ** 2;
      const rms = Math.sqrt(sum / this._meterBuf.length);
      return Math.min(1, Math.max(0, (20 * Math.log10(rms + 1e-8) + 60) / 60)); // -60 dB..0 dB
    }

    /** Record the changed voice (only your voice) for `seconds`, e.g. for "Test my voice". */
    recordVoice(seconds) {
      const tap = this.ctx.createMediaStreamDestination();
      this.voiceVol.connect(tap);
      const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const rec = new MediaRecorder(tap.stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      const done = new Promise((resolve) => {
        rec.onstop = () => {
          this.voiceVol.disconnect(tap);
          resolve(new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] }));
        };
      });
      rec.start(250);
      const timer = setTimeout(() => rec.state !== 'inactive' && rec.stop(), seconds * 1000);
      return { done, stop: () => { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); } };
    }

    dispose() {
      this.stopSounds();
      this.setMic(null);
      this.setMusic(null);
      this.setBackground('none');
      this.setDucking(false);
      this.setGate(false);
      this.setMonitor(false);
      this.chain.dispose();
      this.master.disconnect();
      this.limiter.disconnect();
      this.dest.stream.getTracks().forEach((t) => t.stop());
    }
  }

  E.Engine = Engine;
  E.createVoiceChain = createVoiceChain;

  /**
   * An autotune example you can listen to: a voice sliding smoothly up and down, first as it is,
   * then through `voice`'s autotune. Returns { buffer, real } (real = the real autotune ran).
   */
  E.renderTuneDemo = async (voice, sampleRate = 48000) => {
    const part = 3.4;
    const render = async (v) => {
      const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * part), sampleRate);
      await E.loadPitchWorklet(ctx);
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, 0.15);
      osc.frequency.exponentialRampToValueAtTime(300, 1.55);
      osc.frequency.exponentialRampToValueAtTime(150, 2.95);
      const vib = ctx.createOscillator(); // a touch of natural wobble
      vib.frequency.value = 5.5;
      const vibDepth = makeGain(ctx, 2.5);
      vib.connect(vibDepth).connect(osc.frequency);
      const env = makeGain(ctx, 0);
      env.gain.setValueAtTime(0, 0.1);
      env.gain.linearRampToValueAtTime(0.3, 0.2);
      env.gain.setValueAtTime(0.3, 2.9);
      env.gain.linearRampToValueAtTime(0, 3.05);
      let last = osc;
      for (const [f, q, g] of [[700, 4, 16], [1220, 5, 12], [2600, 6, 8]]) { // an "ah" vowel
        const b = ctx.createBiquadFilter();
        b.type = 'peaking';
        b.frequency.value = f;
        b.Q.value = q;
        b.gain.value = g;
        last.connect(b);
        last = b;
      }
      const lp = ctx.createBiquadFilter();
      lp.frequency.value = 4000;
      const chain = createVoiceChain(ctx);
      chain.set({ ...E.VOICE_DEFAULTS, ...v });
      last.connect(lp).connect(env).connect(chain.input);
      chain.output.connect(ctx.destination);
      osc.start();
      vib.start();
      const real = chain.usesAutotuner;
      const out = await ctx.startRendering();
      chain.dispose();
      return { data: out.getChannelData(0), real };
    };
    const plain = await render({});
    const tuned = await render({ autotune: Math.max(0.6, voice.autotune || 1), autotuneKey: voice.autotuneKey || 0, autotuneScale: voice.autotuneScale || 0, tuneRobot: voice.tuneRobot || 0, tuneMelody: voice.tuneMelody || 0 });
    const gap = Math.floor(sampleRate * 0.5);
    const buffer = new AudioBuffer({ length: plain.data.length + gap + tuned.data.length, numberOfChannels: 1, sampleRate });
    const d = buffer.getChannelData(0);
    d.set(plain.data, 0);
    d.set(tuned.data, plain.data.length + gap);
    let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < d.length; i++) d[i] *= 0.7 / peak;
    return { buffer, real: tuned.real };
  };
})();
