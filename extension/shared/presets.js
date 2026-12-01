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
    v('radio', 'Radio', { lowCut: 400, highCut: 3200, distortion: 0.25, gain: 2 }),
    v('phone', 'Telephone', { bass: -6, lowCut: 350, highCut: 3400, distortion: 0.1, gain: 2 }),
    v('walkie', 'Walkie-talkie', { lowCut: 600, highCut: 2800, distortion: 0.6, gain: 1 }),
    v('megaphone', 'Megaphone', { lowCut: 700, highCut: 4500, distortion: 0.45, metal: 0.2, gain: 1 }),
    v('announcer', 'Announcer', { bass: 3, treble: 2, echo: 0.25, echoTime: 0.12, echoFeedback: 0.3, reverb: 0.3, reverbSize: 3 }),
    v('cave', 'Cave', { echo: 0.35, echoTime: 0.28, echoFeedback: 0.4, reverb: 0.45, reverbSize: 4 }),
    v('space', 'Space', { chorus: 0.4, echo: 0.4, echoTime: 0.5, echoFeedback: 0.5, reverb: 0.5, reverbSize: 6 }),
    v('ghost', 'Ghost', { pitch: 2, lowCut: 200, highCut: 6000, chorus: 0.7, echo: 0.2, echoTime: 0.4, reverb: 0.55, reverbSize: 5 }),
    v('underwater', 'Underwater', { pitch: -1, bass: 4, highCut: 600, chorus: 0.9 }),
  ];

  /** Settings shared by the popup, the Studio and every website tab. */
  E.DEFAULT_SETTINGS = {
    enabled: true, // voice effect on/off (off = your normal voice, soundboard still works)
    websiteMode: true, // change your voice automatically on websites that use the mic
    voiceId: 'natural',
    voiceVolume: 1,
    musicVolume: 0.5,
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
    shortcuts: { toggleEffect: 'Shift+V', nextVoice: 'Shift+N', prevVoice: 'Shift+P', stopSounds: 'Escape', startStop: '' },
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

  E.uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  E.dbToGain = (db) => Math.pow(10, db / 20);
})();
