/*
 * Easy Browser Voice Changer — voice presets, voice parameters and default settings.
 * Plain script (no modules) so it can run in extension pages, content scripts and
 * the page's own world. Everything hangs off one global: EBVC.
 */
(() => {
  'use strict';
  const E = (globalThis.EBVC = globalThis.EBVC || {});
  if (E.VOICE_PARAMS) return;

  /** Every knob a voice can turn. `scale: 'log'` means the slider moves logarithmically. */
  E.VOICE_PARAMS = [
    { key: 'pitch', label: 'Pitch', group: 'Pitch', min: -12, max: 12, step: 0.5, def: 0, unit: 'st' },
    { key: 'autotune', label: 'Autotune', group: 'Pitch', min: 0, max: 1, step: 0.01, def: 0, unit: '%' },
    { key: 'autotuneKey', label: 'Tune key', group: 'Pitch', min: 0, max: 11, step: 1, def: 0, unit: 'note' },
    { key: 'autotuneScale', label: 'Tune scale', group: 'Pitch', min: 0, max: 3, step: 1, def: 0, unit: 'scale' },
    { key: 'tuneRobot', label: 'Robot tune', group: 'Pitch', min: 0, max: 1, step: 0.01, def: 0, unit: '%' },
    { key: 'tuneMelody', label: 'Tune melody', group: 'Pitch', min: 0, max: 1, step: 0.01, def: 0, unit: '%' },

    { key: 'bass', label: 'Bass', group: 'Tone', min: -15, max: 15, step: 0.5, def: 0, unit: 'dB' },
    { key: 'treble', label: 'Treble', group: 'Tone', min: -15, max: 15, step: 0.5, def: 0, unit: 'dB' },
    { key: 'lowCut', label: 'Low cut', group: 'Tone', min: 20, max: 2000, step: 1, def: 20, unit: 'Hz', scale: 'log' },
    { key: 'highCut', label: 'High cut', group: 'Tone', min: 500, max: 20000, step: 1, def: 20000, unit: 'Hz', scale: 'log' },

    { key: 'robot', label: 'Robot', group: 'Character', min: 0, max: 1, step: 0.01, def: 0, unit: '%' },
    { key: 'robotFreq', label: 'Robot speed', group: 'Character', min: 10, max: 400, step: 1, def: 60, unit: 'Hz', scale: 'log' },
    { key: 'metal', label: 'Metallic', group: 'Character', min: 0, max: 0.9, step: 0.01, def: 0, unit: '%' },
    { key: 'distortion', label: 'Grit', group: 'Character', min: 0, max: 1, step: 0.01, def: 0, unit: '%' },
    { key: 'chorus', label: 'Wobble', group: 'Character', min: 0, max: 1, step: 0.01, def: 0, unit: '%' },

    { key: 'echo', label: 'Echo', group: 'Space', min: 0, max: 1, step: 0.01, def: 0, unit: '%' },
    { key: 'echoTime', label: 'Echo time', group: 'Space', min: 0.05, max: 1, step: 0.01, def: 0.25, unit: 's' },
    { key: 'echoFeedback', label: 'Echo repeats', group: 'Space', min: 0, max: 0.85, step: 0.01, def: 0.35, unit: '%' },
    { key: 'reverb', label: 'Reverb', group: 'Space', min: 0, max: 1, step: 0.01, def: 0, unit: '%' },
    { key: 'reverbSize', label: 'Room size', group: 'Space', min: 0.3, max: 6, step: 0.1, def: 2, unit: 's' },

    { key: 'gain', label: 'Volume', group: 'Output', min: -12, max: 12, step: 0.5, def: 0, unit: 'dB' },
  ];

  E.VOICE_DEFAULTS = Object.fromEntries(E.VOICE_PARAMS.map((p) => [p.key, p.def]));

  const v = (id, name, params) => ({ id, name, builtin: true, ...E.VOICE_DEFAULTS, ...params });

  /** Built-in voices. Add your own in the Studio (they're saved separately and can be shared). */
  E.BUILTIN_VOICES = [
    v('natural', 'Natural', {}),
    v('deep', 'Deep', { pitch: -4, bass: 3 }),
    v('giant', 'Giant', { pitch: -7, bass: 4, reverb: 0.2, reverbSize: 2.5 }),
    v('demon', 'Demon', { pitch: -9, bass: 4, lowCut: 60, distortion: 0.35, reverb: 0.3, reverbSize: 3 }),
    v('monster', 'Monster', { pitch: -6, bass: 5, robot: 0.3, robotFreq: 30, distortion: 0.5 }),
    v('villain', 'Villain', { pitch: -5, bass: 5, robot: 0.15, robotFreq: 40, metal: 0.35, distortion: 0.15, reverb: 0.15 }),
    v('chipmunk', 'Chipmunk', { pitch: 9, treble: 2 }),
    v('helium', 'Helium', { pitch: 5, bass: -4, treble: 4 }),
    v('kid', 'Kid', { pitch: 4, bass: -3, treble: 2 }),
    v('robot', 'Robot', { robot: 0.8, robotFreq: 60, metal: 0.55 }),
    v('android', 'Android', { pitch: -2, robot: 0.5, robotFreq: 120, metal: 0.4, chorus: 0.3, highCut: 8000 }),
    v('alien', 'Alien', { pitch: 3, robot: 0.5, robotFreq: 300, chorus: 0.6, reverb: 0.2 }),
    // Autotune voices snap to scales with few notes: the jumps are bigger, so the effect is easy to hear (even when talking).
    v('hardtune', 'Hard Tune', { autotune: 1, autotuneScale: 3, tuneMelody: 0.6, treble: 1, reverb: 0.12, reverbSize: 1.5 }),
    v('popstar', 'Pop Star', { autotune: 0.95, autotuneScale: 1, tuneMelody: 0.3, treble: 2, echo: 0.15, echoTime: 0.18, echoFeedback: 0.2, reverb: 0.2, reverbSize: 2 }),
    v('radio', 'Radio', { lowCut: 400, highCut: 3200, distortion: 0.25, gain: 2 }),
    v('phone', 'Telephone', { bass: -6, lowCut: 350, highCut: 3400, distortion: 0.1, gain: 2 }),
    v('walkie', 'Walkie-talkie', { lowCut: 600, highCut: 2800, distortion: 0.6, gain: 1 }),
    v('megaphone', 'Megaphone', { lowCut: 700, highCut: 4500, distortion: 0.45, metal: 0.2, gain: 1 }),
    v('announcer', 'Announcer', { bass: 3, treble: 2, echo: 0.25, echoTime: 0.12, echoFeedback: 0.3, reverb: 0.3, reverbSize: 3 }),
    v('cave', 'Cave', { echo: 0.35, echoTime: 0.28, echoFeedback: 0.4, reverb: 0.45, reverbSize: 4 }),
    v('space', 'Space', { chorus: 0.4, echo: 0.4, echoTime: 0.5, echoFeedback: 0.5, reverb: 0.5, reverbSize: 6 }),
    v('ghost', 'Ghost', { pitch: 2, lowCut: 200, highCut: 6000, chorus: 0.7, echo: 0.2, echoTime: 0.4, reverb: 0.55, reverbSize: 5 }),
    v('underwater', 'Underwater', { pitch: -1, bass: 4, highCut: 600, chorus: 0.9 }),
    v('zombie', 'Zombie', { pitch: -3, lowCut: 150, highCut: 4000, distortion: 0.4, chorus: 0.3, robot: 0.2, robotFreq: 18 }),
    v('ogre', 'Ogre', { pitch: -11, bass: 6, distortion: 0.15, reverb: 0.1, reverbSize: 1.5 }),
    v('elf', 'Elf', { pitch: 7, treble: 3, chorus: 0.25, reverb: 0.15, reverbSize: 1.5 }),
    v('dizzy', 'Dizzy', { pitch: -0.5, chorus: 1, echo: 0.15, echoTime: 0.09, echoFeedback: 0.25 }),
    v('cyborg', 'Cyborg', { pitch: -1, robot: 0.35, robotFreq: 90, metal: 0.3, echo: 0.15, echoTime: 0.08, echoFeedback: 0.2 }),
    v('oldradio', 'Old Radio', { lowCut: 500, highCut: 2500, distortion: 0.4, chorus: 0.15, gain: 2 }),
    v('bathroom', 'Bathroom', { treble: 1, reverb: 0.4, reverbSize: 0.8 }),
    v('choir', 'Choir', { autotune: 0.9, autotuneScale: 1, tuneMelody: 0.3, chorus: 1, reverb: 0.5, reverbSize: 4 }),
    v('robosinger', 'Robo Singer', { autotune: 1, autotuneScale: 3, tuneMelody: 0.6, tuneRobot: 0.6, robot: 0.2, robotFreq: 100, metal: 0.2, reverb: 0.15 }),
  ];

  /** Voice library categories (built-in voices); custom voices get their own "My voices" group. */
  E.VOICE_CATEGORIES = [
    { id: 'basics', name: 'Basics' },
    { id: 'funny', name: 'Funny' },
    { id: 'scary', name: 'Scary' },
    { id: 'robots', name: 'Robots & sci-fi' },
    { id: 'music', name: 'Music' },
    { id: 'radio', name: 'Radio & phone' },
    { id: 'places', name: 'Places' },
  ];
  const CATEGORY_OF = {
    natural: 'basics', deep: 'basics', kid: 'basics',
    chipmunk: 'funny', helium: 'funny',
    giant: 'scary', demon: 'scary', monster: 'scary', villain: 'scary', ghost: 'scary',
    robot: 'robots', android: 'robots', alien: 'robots',
    hardtune: 'music', popstar: 'music',
    radio: 'radio', phone: 'radio', walkie: 'radio', megaphone: 'radio', announcer: 'radio',
    cave: 'places', space: 'places', underwater: 'places', bathroom: 'places',
    zombie: 'scary', ogre: 'scary', elf: 'funny', dizzy: 'funny', cyborg: 'robots', oldradio: 'radio', choir: 'music', robosinger: 'music',
  };
  for (const voice of E.BUILTIN_VOICES) voice.category = voice.category || CATEGORY_OF[voice.id] || 'basics';
  E.DEFAULT_PINNED = ['natural', 'deep', 'demon', 'chipmunk', 'robot', 'alien', 'hardtune', 'radio', 'cave', 'ghost'];

  /** Settings shared by the popup, the Studio and every website tab. */
  E.DEFAULT_SETTINGS = {
    enabled: true, // voice effect on/off (off = your normal voice, soundboard still works)
    websiteMode: true, // change your voice automatically on websites that use the mic
    voiceId: 'natural',
    voiceVolume: 1,
    musicVolume: 0.5,
    musicToCall: true, // send the music to the call (off = only you hear it)
    soundVolume: 0.8,
    hearSelf: false, // hear your changed voice in your own speakers/headphones
    hearSounds: true, // hear soundboard + music in your own speakers/headphones
    monitorVolume: 0.8,
    musicSource: 'none', // 'none' | 'device' | 'tab' (tab only in the Studio, Chromium browsers)
    musicDeviceLabel: '',
    micDeviceLabel: '',
    outputDeviceLabel: '',
    noiseSuppression: true,
    echoCancellation: true,
    autoGainControl: false,
    // Keyboard shortcuts while the voice changer tab is focused (sound keys live on each sound).
    shortcuts: {
      toggleEffect: 'Shift+V', nextVoice: 'Shift+N', prevVoice: 'Shift+P', randomVoice: 'Shift+R',
      muteMic: 'Shift+M', stopSounds: 'Escape', startStop: '', holdEffect: '',
    },
    pinnedVoices: null, // null = the default set (E.DEFAULT_PINNED); custom voices are pinned when made
    voiceKeys: {}, // voiceId → shortcut
    micMuted: false, // mute your voice (soundboard, music and background keep playing)
    backgroundId: 'none', // looping ambience under your voice (see backgrounds.js)
    backgroundVolume: 0.3,
    duckMusic: false, // lower the music while you talk
    voiceGate: false, // only send your voice while you're talking (like Discord's voice activity)
    voiceGateAuto: true, // pick the sensitivity automatically from your background noise
    voiceGateThreshold: -45, // dB: your mic opens above this level (when not automatic)
    levelSounds: true, // play every soundboard sound at a similar loudness
    smoothPitch: true, // use the AudioWorklet pitch shifter (turn off to use the basic one)
    theme: 'dark', // 'dark' | 'light' | 'auto'
    animations: true,
    compactView: false,
    pageBackground: 0, // your own background picture (0 = none; otherwise when it was set, so every tab reloads it)
    pageBackgroundDim: 0.55, // how much the theme colour covers the picture (keeps text readable)
    pageBackgroundBlur: 0, // px
    lastSeenRelease: '', // newest release notes you've opened ("New" badge on What's new)
    discordTipSeen: false, // dismissed the "turn off Discord's noise suppression" tip
  };

  /** Clamp/clean any voice object (e.g. imported from a friend) into a safe, complete voice. */
  E.normalizeVoice = (raw, fallbackName = 'Custom voice') => {
    const out = { ...E.VOICE_DEFAULTS };
    for (const p of E.VOICE_PARAMS) {
      const n = Number(raw?.[p.key]);
      if (Number.isFinite(n)) out[p.key] = Math.min(p.max, Math.max(p.min, n));
    }
    out.name = String(raw?.name || fallbackName).trim().slice(0, 40) || fallbackName;
    out.id = typeof raw?.id === 'string' && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : E.uid('v');
    return out;
  };

  E.findVoice = (id, customVoices = []) =>
    customVoices.find((x) => x.id === id) || E.BUILTIN_VOICES.find((x) => x.id === id) || E.BUILTIN_VOICES[0];

  E.allVoices = (customVoices = []) => [...E.BUILTIN_VOICES, ...customVoices];

  /** Short human summary of a voice, e.g. "−4 st · grit · reverb". */
  E.describeVoice = (voice) => {
    const parts = [];
    if (voice.pitch) parts.push(`${voice.pitch > 0 ? '+' : '−'}${Math.abs(voice.pitch)} st`);
    if (voice.autotune > 0.05 || voice.tuneRobot > 0.05) parts.push(voice.tuneRobot > 0.3 ? 'robot autotune' : 'autotune');
    if (voice.robot > 0.05) parts.push('robot');
    if (voice.metal > 0.05) parts.push('metal');
    if (voice.distortion > 0.05) parts.push('grit');
    if (voice.chorus > 0.05) parts.push('wobble');
    if (voice.lowCut > 150 || voice.highCut < 9000) parts.push('filter');
    if (voice.echo > 0.05) parts.push('echo');
    if (voice.reverb > 0.05) parts.push('reverb');
    if (!parts.length && (voice.bass || voice.treble)) parts.push('tone');
    return parts.length ? parts.join(' · ') : 'no effect';
  };

  /** Recognise virtual cable devices so we never process (or loop) our own output. */
  E.isVirtualDevice = (label = '') =>
    /voicechanger|vb-audio|cable (input|output)|blackhole|voicemeeter|ebvc_/i.test(label);

  /* ---------- autotune helpers ---------- */
  E.NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  E.SCALE_NAMES = ['Chromatic', 'Major', 'Minor', 'Pentatonic'];
  const SCALES = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 7, 9]];

  /** Frequency of the note in (key, scale) closest to f. */
  E.nearestNote = (f, key = 0, scale = 0) => {
    const notes = SCALES[scale] || SCALES[0];
    const midi = 69 + 12 * Math.log2(f / 440);
    let best = Math.round(midi);
    let bestDist = Infinity;
    for (let m = Math.floor(midi) - 2; m <= Math.ceil(midi) + 2; m++) {
      if (!notes.includes((((m - key) % 12) + 12) % 12)) continue;
      const d = Math.abs(m - midi);
      if (d < bestDist) { bestDist = d; best = m; }
    }
    return 440 * Math.pow(2, (best - 69) / 12);
  };

  /**
   * Pitch of a voice/instrument snippet in Hz, or 0 if there's no clear pitch (silence,
   * noise, "s" sounds). Normalised autocorrelation on a 2× decimated signal: cheap enough
   * to run ~30 times a second in any page.
   */
  E.detectPitch = (buf, sampleRate, minF = 70, maxF = 1000) => {
    const n = buf.length >> 1;
    const x = E._pitchScratch && E._pitchScratch.length === n ? E._pitchScratch : (E._pitchScratch = new Float32Array(n));
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const v = (buf[2 * i] + buf[2 * i + 1]) * 0.5;
      x[i] = v;
      energy += v * v;
    }
    if (Math.sqrt(energy / n) < 0.0015) return 0; // too quiet (about -56 dB)
    const sr = sampleRate / 2;
    const minLag = Math.max(2, Math.floor(sr / maxF));
    const maxLag = Math.min(Math.floor(sr / minF), (n >> 1) - 1);
    const w = n - maxLag;
    const nsdf = new Float32Array(maxLag + 2);
    let top = 0;
    for (let lag = minLag; lag <= maxLag + 1; lag++) {
      let ac = 0;
      let e = 0;
      for (let i = 0; i < w; i++) {
        const a = x[i];
        const b = x[i + lag];
        ac += a * b;
        e += a * a + b * b;
      }
      nsdf[lag] = e > 0 ? (2 * ac) / e : 0;
      if (lag <= maxLag && nsdf[lag] > top) top = nsdf[lag];
    }
    if (top < 0.6) return 0; // not clearly pitched
    const threshold = top * 0.9;
    for (let lag = minLag + 1; lag <= maxLag; lag++) {
      const c = nsdf[lag];
      if (c >= threshold && c >= nsdf[lag - 1] && c >= nsdf[lag + 1]) {
        const a = nsdf[lag - 1];
        const b = nsdf[lag + 1];
        const den = a - 2 * c + b;
        const shift = den ? (0.5 * (a - b)) / den : 0; // parabolic interpolation
        return sr / (lag + shift);
      }
    }
    return 0;
  };

  E.uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  E.dbToGain = (db) => Math.pow(10, db / 20);
})();
