/*
 * Easy Browser Voice Changer — Studio.
 * The full app: voices, voice editor, soundboard, music, and the "virtual mic" output
 * that lets any app on your computer hear your changed voice.
 */
(() => {
  'use strict';
  const E = globalThis.EBVC;
  const $ = (id) => document.getElementById(id);
  const md = navigator.mediaDevices;
  const isFirefox = /firefox/i.test(navigator.userAgent);
  const canPickTab = !!(md && md.getDisplayMedia) && !isFirefox; // Firefox can't capture tab audio
  const canSink = 'setSinkId' in HTMLMediaElement.prototype;
  const MAX_SOUND_MB = 8;

  const ICON = {
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4z"/></svg>',
    pinOn: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5" fill="none"/><path d="M9 3h6l-1 6 4 4H6l4-4z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
  };

  /* Look of each voice category (hue + icon) and each background. */
  const CATEGORY_LOOK = {
    basics: { hue: 250 }, funny: { hue: 42 }, scary: { hue: 352 }, robots: { hue: 188 },
    music: { hue: 310 }, radio: { hue: 140 }, places: { hue: 168 }, custom: { hue: 268 },
  };
  const CATEGORY_ICON = {"basics": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"9\" y=\"3\" width=\"6\" height=\"11\" rx=\"3\"/><path d=\"M5 11a7 7 0 0 0 14 0M12 18v3\"/></svg>", "funny": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01\"/></svg>", "scary": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 21V10a7 7 0 0 1 14 0v11l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2z\"/><path d=\"M9.5 10h.01M14.5 10h.01\"/></svg>", "robots": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"8\" width=\"16\" height=\"12\" rx=\"3\"/><path d=\"M12 4v4M9 13h.01M15 13h.01M9 17h6\"/></svg>", "music": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 18V5l11-2v13\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/><circle cx=\"17\" cy=\"16\" r=\"3\"/></svg>", "radio": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/></svg>", "places": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 20l6-11 4 7 3-4 5 8z\"/></svg>", "custom": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z\"/></svg>"};
  const BG_ICON = {"none": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M5.6 5.6l12.8 12.8\"/></svg>", "rain": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M17 15a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.5A3.5 3.5 0 0 0 6 15z\"/><path d=\"M8 19l-1 2M12 19l-1 2M16 19l-1 2\"/></svg>", "storm": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M17 14a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.5A3.5 3.5 0 0 0 6 14z\"/><path d=\"M13 14l-3 4h4l-3 4\"/></svg>", "wind": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7\"/></svg>", "ocean": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 12c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 17c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 7c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2\"/></svg>", "static": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 12h3l2-6 3 12 3-9 2 6 2-3h5\"/></svg>", "cafe": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3\"/></svg>", "spaceship": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 2c3 2 5 6 5 10l-2 4H9l-2-4c0-4 2-8 5-10z\"/><circle cx=\"12\" cy=\"10\" r=\"2\"/><path d=\"M9 16l-2 5 3-2M15 16l2 5-3-2\"/></svg>", "fire": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 22a7 7 0 0 0 7-7c0-4-3-6-4-9-1 2-2 3-4 3 0-2 0-4-2-6-1 4-4 6-4 12a7 7 0 0 0 7 7z\"/></svg>", "underwater": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"8\" cy=\"16\" r=\"3\"/><circle cx=\"15\" cy=\"9\" r=\"2.5\"/><circle cx=\"17\" cy=\"17\" r=\"1.5\"/><circle cx=\"9\" cy=\"6\" r=\"1.5\"/></svg>"};
  const BG_HUE = { none: 240, rain: 210, storm: 260, wind: 190, ocean: 200, static: 40, cafe: 30, spaceship: 280, fire: 18, underwater: 185 };
  const voiceLook = (v) => {
    const cat = v.builtin ? v.category || 'basics' : 'custom';
    return { hue: (CATEGORY_LOOK[cat] || CATEGORY_LOOK.basics).hue, icon: CATEGORY_ICON[cat] || CATEGORY_ICON.basics };
  };
  /** Stable hue for a sound: from its category, or its name. */
  const soundHue = (snd) => {
    if (snd.cat === 'Starter') return 280;
    const key = snd.cat || snd.name || '';
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360;
    return snd.cat ? h : 250;
  };

  let settings = { ...E.DEFAULT_SETTINGS };
  let customVoices = [];
  let sounds = [];
  let customBackgrounds = []; // your own background sounds: { id, name }
  let devices = [];
  const pickedOutputs = new Map(); // label → deviceId (Firefox's selectAudioOutput)

  const live = { running: false, starting: false, ctx: null, engine: null, mic: null, music: null, musicKey: '', out: null, raf: 0 };
  let editing = null; // { draft, id } while the voice editor is open
  let editingSoundId = null;
  let editingSoundKey = '';
  let preview = null; // { ctx, sources: Set }
  let musicToken = 0;

  /* ================= helpers ================= */

  const svgIcon = (markup) => document.importNode(
    new DOMParser().parseFromString(markup.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').documentElement, true);

  function el(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'icon') n.append(svgIcon(v));
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children) if (c != null) n.append(c);
    return n;
  }

  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  const errText = (err) => {
    const name = err && err.name;
    if (name === 'NotAllowedError') return 'Microphone permission was blocked. Allow it in the address bar and try again.';
    if (name === 'NotFoundError') return 'No microphone found.';
    if (name === 'NotReadableError') return 'The microphone is busy or unavailable.';
    return (err && err.message) || String(err);
  };

  const setFill = (input) => {
    const p = ((input.value - input.min) / (input.max - input.min)) * 100;
    input.style.setProperty('--fill', `${p}%`);
  };

  const currentVoice = () => E.findVoice(settings.voiceId, customVoices);

  function download(name, data, type = 'application/json') {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const ta = el('textarea', { style: 'position:fixed;opacity:0' });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  }

  const findDevice = (kind, label) => {
    if (!label) return null;
    const d = devices.find((x) => x.kind === kind && x.label === label);
    return d ? d.deviceId : kind === 'audiooutput' ? pickedOutputs.get(label) || null : null;
  };

  /** The virtual-mic output we'd suggest, e.g. "VoiceChanger (voice output)" or "CABLE Input". */
  const isVoiceOutput = (label) =>
    /voicechanger(?!.*music)|ebvc_voice|cable input|blackhole/i.test(label) && !/cable-[a-d]/i.test(label);
  const micNameFor = (outLabel) => {
    if (/voicechanger|ebvc/i.test(outLabel)) return 'VoiceChanger Mic';
    if (/cable input/i.test(outLabel)) return 'CABLE Output';
    return outLabel;
  };

  /* ================= rendering ================= */

  const pinnedIds = () => (Array.isArray(settings.pinnedVoices) ? settings.pinnedVoices : E.DEFAULT_PINNED);
  const isPinned = (id) => pinnedIds().includes(id);

  async function setPinned(ids, on) {
    const pins = pinnedIds().filter((x) => !ids.includes(x));
    await E.updateSettings({ pinnedVoices: on ? [...pins, ...ids] : pins });
  }

  let justPicked = null; // voice id the user just clicked (gets a little "pop")

  /** One voice card (used on the home screen and in the library). */
  function voiceCard(v, { onPick } = {}) {
    const active = v.id === settings.voiceId;
    const item = el('div', { class: `voice${active ? ' active' : ''}${active && justPicked === v.id ? ' picked' : ''}`, 'data-voice': v.id });
    const look = voiceLook(v);
    item.style.setProperty('--hue', look.hue);
    const desc = v.builtin ? E.describeVoice(v) : `custom · ${E.describeVoice(v)}`;
    const name = el('span', { class: 'name' }, v.name);
    item.append(el('button', {
      class: 'pick', type: 'button', title: `${v.name} · ${desc}`,
      onclick: () => { justPicked = v.id; E.updateSettings({ voiceId: v.id, enabled: true }); if (onPick) onPick(v); },
    }, el('span', { class: 'vicon', icon: look.icon }), el('span', { class: 'vtext' }, name, el('span', { class: 'desc' }, desc))));
    const pinned = isPinned(v.id);
    const tools = el('div', { class: 'voice-tools' },
      el('button', {
        class: `icon-btn pin${pinned ? ' on' : ''}`, type: 'button', icon: pinned ? ICON.pinOn : ICON.pin,
        title: pinned ? 'Unpin from home' : 'Pin to home', 'aria-label': `${pinned ? 'Unpin' : 'Pin'} ${v.name}`,
        onclick: () => setPinned([v.id], !pinned),
      }),
      el('button', {
        class: 'icon-btn edit', type: 'button', icon: ICON.edit,
        title: v.builtin ? 'Customize (saves a copy)' : 'Edit', 'aria-label': `Edit ${v.name}`,
        onclick: () => openEditor(v, false),
      }));
    if (!v.builtin) {
      tools.append(el('button', {
        class: 'icon-btn remove', type: 'button', icon: ICON.trash, title: 'Remove', 'aria-label': `Remove ${v.name}`,
        onclick: () => removeVoice(v.id),
      }));
    }
    item.append(tools);
    return item;
  }

  /** Home screen: your pinned voices (+ the current one if it isn't pinned). */
  function renderVoices() {
    const wrap = $('voices');
    wrap.textContent = '';
    const all = E.allVoices(customVoices);
    const list = pinnedIds().map((id) => all.find((v) => v.id === id)).filter(Boolean);
    const cur = currentVoice();
    if (!list.includes(cur)) list.push(cur);
    list.forEach((v, i) => { const c = voiceCard(v); c.style.setProperty('--i', i); wrap.append(c); });
    renderHero();
    const more = all.length - list.length;
    wrap.append(el('button', { class: 'more-card', type: 'button', onclick: () => openLibrary() },
      more > 0 ? `+ ${more} more in the library` : 'Open the voice library'));
    if ($('libraryDlg').open) renderLibrary();
  }

  let heroVoiceId = null;
  function renderHero() {
    const v = editing ? { ...currentVoice(), ...editing.draft, name: $('voiceName').value || 'Editing…' } : currentVoice();
    const look = voiceLook(currentVoice());
    $('heroVoice').textContent = v.name;
    $('heroDesc').textContent = settings.enabled ? E.describeVoice(v) : 'voice effect off · your normal voice';
    const icon = $('heroIcon');
    icon.textContent = '';
    icon.append(svgIcon(look.icon));
    $('hero').style.setProperty('--hue', look.hue);
    $('tuneDemoBtn').hidden = !(settings.enabled && v.autotune > 0.005);
    if (heroVoiceId !== null && heroVoiceId !== v.id) {
      const box = $('heroVoice').parentElement;
      box.classList.remove('hero-voice-change');
      void box.offsetWidth; // restart the animation
      box.classList.add('hero-voice-change');
    }
    heroVoiceId = v.id;
  }

  let libCat = 'all';
  function renderLibrary() {
    const all = E.allVoices(customVoices);
    const q = $('librarySearch').value.trim().toLowerCase();
    const groups = [{ id: 'all', name: 'All' }, { id: 'pinned', name: 'Pinned' }];
    if (customVoices.length) groups.push({ id: 'custom', name: 'My voices' });
    groups.push(...E.VOICE_CATEGORIES);
    const inGroup = (v, g) => g === 'all' || (g === 'pinned' ? isPinned(v.id) : g === 'custom' ? !v.builtin : v.builtin && v.category === g);
    const cats = $('libraryCats');
    cats.textContent = '';
    for (const g of groups) {
      const n = all.filter((v) => inGroup(v, g.id)).length;
      cats.append(el('button', { class: `chip${libCat === g.id ? ' active' : ''}`, type: 'button', onclick: () => { libCat = g.id; renderLibrary(); } },
        g.name, el('span', { class: 'count' }, String(n))));
    }
    const matches = (v) => !q || `${v.name} ${E.describeVoice(v)} ${(E.VOICE_CATEGORIES.find((c) => c.id === v.category) || {}).name || ''}`.toLowerCase().includes(q);
    const grid = $('libraryGrid');
    grid.textContent = '';
    const list = all.filter((v) => inGroup(v, libCat) && matches(v));
    if (!list.length) grid.append(el('div', { class: 'empty' }, 'No voices match.'));
    if (libCat === 'all' && !q) {
      // Grouped by category for browsing.
      const sections = [...(customVoices.length ? [{ id: 'custom', name: 'My voices' }] : []), ...E.VOICE_CATEGORIES];
      for (const sec of sections) {
        const items = list.filter((v) => inGroup(v, sec.id));
        if (!items.length) continue;
        grid.append(el('div', { class: 'lib-group' }, sec.name));
        for (const v of items) grid.append(voiceCard(v));
      }
    } else {
      for (const v of list) grid.append(voiceCard(v));
    }
  }

  function openLibrary() {
    $('librarySearch').value = '';
    libCat = 'all';
    renderLibrary();
    staggerIn($('libraryGrid'));
    $('libraryDlg').showModal();
    $('librarySearch').focus();
  }

  /** Cards slide in one after another (only when a grid first appears, not on every update). */
  function staggerIn(grid) {
    [...grid.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 24)));
    grid.classList.add('stagger');
    clearTimeout(grid._staggerTimer);
    grid._staggerTimer = setTimeout(() => grid.classList.remove('stagger'), 1400);
  }

  function randomVoice() {
    const all = E.allVoices(customVoices).filter((v) => v.id !== settings.voiceId);
    const v = all[Math.floor(Math.random() * all.length)];
    E.updateSettings({ voiceId: v.id, enabled: true });
    toast(`Voice: ${v.name}`);
  }

  let soundCat = 'all';
  const soundCategories = () => [...new Set(sounds.map((x) => (x.cat || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

  function renderSoundToolbar() {
    const cats = soundCategories();
    const show = sounds.length >= 6 || cats.length > 0;
    $('soundToolbar').hidden = !show;
    if (soundCat !== 'all' && !cats.includes(soundCat)) soundCat = 'all';
    const wrap = $('soundCats');
    wrap.textContent = '';
    wrap.hidden = !cats.length;
    for (const c of ['all', ...cats]) {
      wrap.append(el('button', { class: `chip${soundCat === c ? ' active' : ''}`, type: 'button', onclick: () => { soundCat = c; renderPads(); } },
        c === 'all' ? 'All' : c));
    }
    const list = $('soundCatList');
    list.textContent = '';
    for (const c of cats) list.append(el('option', { value: c }));
  }

  function renderPads() {
    renderSoundToolbar();
    const wrap = $('pads');
    wrap.textContent = '';
    const q = $('soundSearch').value.trim().toLowerCase();
    const visible = sounds.filter((x) => (soundCat === 'all' || (x.cat || '') === soundCat) && (!q || x.name.toLowerCase().includes(q)));
    if (sounds.length && !visible.length) wrap.append(el('div', { class: 'empty' }, 'No sounds match.'));
    visible.forEach((s) => {
      const pad = el('div', { class: 'pad', 'data-id': s.id });
      pad.style.setProperty('--hue', soundHue(s));
      const hit = el('button', { class: 'hit', type: 'button', title: `Play ${s.name}`, onclick: () => playSound(s.id) }, s.name);
      pad.append(hit);
      if (s.key) pad.append(el('span', { class: 'key' }, comboText(normCombo(s.key))));
      const flags = [];
      if (s.loop) flags.push('↻');
      if (s.target === 'me') flags.push('🎧');
      if (s.mode === 'overlap') flags.push('⧉');
      if (flags.length) pad.append(el('span', { class: 'flags', title: [s.loop && 'Loops', s.target === 'me' && 'Only you hear it', s.mode === 'overlap' && 'Plays copies on top'].filter(Boolean).join(' · ') }, flags.join(' ')));
      pad.append(el('div', { class: 'pad-actions' },
        el('button', {
          class: 'act edit', type: 'button', icon: ICON.edit, title: 'Rename, volume, key or trim', 'aria-label': `Edit ${s.name}`,
          onclick: () => openSoundEditor(s.id),
        }, 'Edit'),
        el('button', {
          class: 'act remove', type: 'button', icon: ICON.trash, title: 'Remove from the soundboard', 'aria-label': `Remove ${s.name}`,
          onclick: () => removeSound(s.id),
        }, 'Remove')));
      pad.addEventListener('contextmenu', (e) => { // right-click = edit
        e.preventDefault();
        openSoundEditor(s.id);
      });
      wrap.append(pad);
    });
    wrap.append(el('button', { class: 'pad add', type: 'button', onclick: () => $('soundFile').click() }, '+ Add sounds'));
    if (!sounds.length) wrap.append(el('button', { class: 'pad add', type: 'button', onclick: () => { renderSfx(); $('sfxDlg').showModal(); } }, '+ Free sounds'));
  }

  function renderSettings() {
    for (const key of TOGGLES) $(key).checked = !!settings[key];
    $('muteBtn').classList.toggle('muted', !!settings.micMuted);
    $('muteBtn').textContent = settings.micMuted ? 'Unmute mic' : 'Mute mic';
    renderBackgrounds();
    applyAppearance();
    renderStatus();
    $('fxState').textContent = settings.enabled ? 'On' : 'Off';
    $('fxState').classList.toggle('off', !settings.enabled);
    for (const key of SLIDERS) {
      const input = $(key);
      if (document.activeElement !== input) input.value = settings[key];
      showValue(input);
    }
  }

  const TOGGLES = ['enabled', 'smoothPitch', 'musicToCall', 'hearSelf', 'hearSounds', 'duckMusic', 'voiceGate', 'voiceGateAuto', 'noiseSuppression', 'echoCancellation', 'autoGainControl', 'websiteMode', 'levelSounds', 'animations', 'compactView'];

  /** Theme, animations and compact view. */
  function applyAppearance() {
    const root = document.documentElement;
    root.dataset.theme = settings.theme || 'dark';
    root.dataset.motion = settings.animations === false ? 'off' : 'on';
    document.body.classList.toggle('compact', !!settings.compactView);
    $('compactBtn').setAttribute('aria-pressed', String(!!settings.compactView));
    for (const b of document.querySelectorAll('#themeSeg button')) {
      const on = b.dataset.theme === (settings.theme || 'dark');
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    }
    applyPageBackground();
    if (E.refreshNewsBadge) E.refreshNewsBadge();
    renderGate();
  }

  /* ---------- voice activity (only send my voice while I talk) ---------- */
  const GATE_MIN = -80;
  const GATE_MAX = -10;
  const gatePos = (db) => `${Math.max(0, Math.min(100, ((db - GATE_MIN) / (GATE_MAX - GATE_MIN)) * 100))}%`;
  function renderGate() {
    $('gateBox').hidden = !settings.voiceGate;
    const auto = settings.voiceGateAuto !== false;
    const input = $('voiceGateThreshold');
    $('gateSensRow').classList.toggle('disabled', auto);
    input.disabled = auto;
    if (document.activeElement !== input) input.value = settings.voiceGateThreshold ?? -45;
    setFill(input);
    input.nextElementSibling.textContent = auto ? 'auto' : `${input.value} dB`;
    renderGateMeter();
  }
  function renderGateMeter() {
    if ($('gateBox').hidden) return;
    const g = live.engine && live.engine.gateState;
    if (!live.running || !g || !g.on) {
      $('gateLevel').style.width = '0';
      $('gateMark').style.left = gatePos(settings.voiceGateAuto !== false ? -50 : settings.voiceGateThreshold ?? -45);
      $('gateState').textContent = 'Start the voice changer to see your mic level';
      $('gateBox').classList.remove('open');
      return;
    }
    $('gateLevel').style.width = gatePos(g.level);
    $('gateMark').style.left = gatePos(g.threshold);
    $('gateBox').classList.toggle('open', g.open);
    $('gateState').textContent = g.open ? 'Sending your voice' : 'Mic silent (not talking)';
  }

  /* ---------- your own background picture ---------- */
  let pageBg = { stamp: 0, url: '' };
  async function applyPageBackground() {
    const root = document.documentElement;
    const stamp = settings.pageBackground || 0;
    if (stamp !== pageBg.stamp) {
      pageBg.stamp = stamp;
      if (pageBg.url) URL.revokeObjectURL(pageBg.url);
      pageBg.url = '';
      const blob = stamp ? await E.media.getFile('pageBackground').catch(() => null) : null;
      if (stamp !== pageBg.stamp) return; // changed again meanwhile
      if (blob) pageBg.url = URL.createObjectURL(blob);
      $('pageBgImg').style.backgroundImage = pageBg.url ? `url("${pageBg.url}")` : '';
      $('pbPreview').style.backgroundImage = pageBg.url ? `url("${pageBg.url}")` : '';
    }
    const on = !!pageBg.url;
    root.dataset.bgimage = on ? 'on' : 'off';
    const dim = Number.isFinite(settings.pageBackgroundDim) ? settings.pageBackgroundDim : 0.55;
    const blur = Number.isFinite(settings.pageBackgroundBlur) ? settings.pageBackgroundBlur : 0;
    $('pageBg').style.setProperty('--pb-dim', String(dim));
    $('pageBg').style.setProperty('--pb-blur', `${blur}px`);
    $('pbRemove').hidden = !on;
    $('pbPick').textContent = on ? 'Change picture' : 'Choose picture';
    for (const r of document.querySelectorAll('.pb-adjust')) r.hidden = !on;
    for (const [id, v, text] of [['pageBackgroundDim', dim, `${Math.round(dim * 100)}%`], ['pageBackgroundBlur', blur, `${blur}px`]]) {
      const input = $(id);
      if (document.activeElement !== input) input.value = v;
      setFill(input);
      input.nextElementSibling.textContent = text;
    }
  }

  /** Big photos are scaled down (max 2560 px) so the page stays quick. */
  async function shrinkImage(file) {
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
      if (scale === 1 && file.size < 3 * 1024 * 1024) return file;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * scale));
      c.height = Math.max(1, Math.round(bmp.height * scale));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/webp', 0.86));
      return blob && blob.size ? blob : file;
    } catch (_) {
      return file;
    }
  }

  async function setPageBackground(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast('Pick an image (JPG, PNG, WebP, GIF…).'); return; }
    try {
      await E.media.putFile('pageBackground', await shrinkImage(file));
      await E.updateSettings({ pageBackground: Date.now() });
      toast('Background picture set. Use Dim and Blur to fine-tune it.');
    } catch (err) {
      toast(`Couldn't use that picture: ${errText(err)}`);
    }
  }

  async function removePageBackground() {
    await E.media.removeFile('pageBackground').catch(() => {});
    await E.updateSettings({ pageBackground: 0 });
    toast('Background picture removed.');
  }

  const CUSTOM_BG_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
  const UPLOAD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
  function renderBackgrounds() {
    const grid = $('bgGrid');
    const cur = settings.backgroundId || 'none';
    const want = [...E.BACKGROUNDS.map((b) => b.id), ...customBackgrounds.map((b) => b.id), '+'].join('|');
    if (grid.dataset.cards !== want) {
      grid.dataset.cards = want;
      grid.textContent = '';
      for (const b of E.BACKGROUNDS) {
        const card = el('button', { class: 'bg-card', type: 'button', role: 'radio', 'data-bg': b.id, icon: BG_ICON[b.id] || BG_ICON.none,
          onclick: () => E.updateSettings({ backgroundId: b.id }) }, b.name);
        card.style.setProperty('--hue', BG_HUE[b.id] || 220);
        grid.append(card);
      }
      for (const b of customBackgrounds) {
        const del = el('span', { class: 'bg-del', role: 'button', tabindex: '0', title: `Remove “${b.name}”`, 'aria-label': `Remove ${b.name}`, icon: ICON.trash,
          onclick: (e) => { e.stopPropagation(); removeBackground(b.id); },
          onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); removeBackground(b.id); } } });
        const card = el('button', { class: 'bg-card custom', type: 'button', role: 'radio', 'data-bg': b.id, icon: CUSTOM_BG_ICON, title: b.name,
          onclick: () => E.updateSettings({ backgroundId: b.id }) }, el('span', { class: 'bg-name' }, b.name), del);
        card.style.setProperty('--hue', 300);
        grid.append(card);
      }
      const add = el('button', { class: 'bg-card add', type: 'button', id: 'addBgBtn', icon: UPLOAD_ICON, title: 'Use your own sound as a background (it loops under your voice)',
        onclick: () => $('bgFile').click() }, 'Your own…');
      add.style.setProperty('--hue', 250);
      grid.append(add);
    }
    for (const c of grid.children) {
      if (!c.dataset.bg) continue;
      const on = c.dataset.bg === cur;
      c.classList.toggle('active', on);
      c.setAttribute('aria-checked', String(on));
    }
  }

  const MAX_BG_SECONDS = 180;
  /** Add your own background sound. Small files are kept as they are; big ones become a 3-minute mono loop. */
  async function addBackgroundFile(file) {
    if (!file) return;
    if (!/^(audio|video)\//.test(file.type) && !/\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba|webm|mp4|m4v|mov|mkv)$/i.test(file.name)) {
      toast('Pick an audio file (MP3, WAV, OGG, M4A, FLAC…).');
      return;
    }
    const btn = $('addBgBtn');
    if (btn) btn.classList.add('busy');
    try {
      const bytes = await file.arrayBuffer();
      let buffer;
      try {
        buffer = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(bytes.slice(0));
      } catch (_) {
        toast(`“${file.name}” can't be played in this browser.`);
        return;
      }
      const keep = /^audio\//.test(file.type) && file.size <= MAX_SOUND_MB * 1024 * 1024;
      const data = keep
        ? { mime: file.type, data: E.bufferToBase64(bytes) }
        : { mime: 'audio/wav', data: E.bufferToBase64(encodeWav(buffer, 0, Math.min(MAX_BG_SECONDS, buffer.duration))) };
      const id = E.uid('custombg');
      const name = file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim().slice(0, 32) || 'My background';
      await E.store.set({ [`bgsound:${id}`]: data });
      const r = await E.store.get('customBackgrounds');
      const list = Array.isArray(r.customBackgrounds) ? r.customBackgrounds : [];
      await E.store.set({ customBackgrounds: [...list, { id, name }] });
      await E.updateSettings({ backgroundId: id });
      toast(`“${name}” is now your background${keep || buffer.duration <= MAX_BG_SECONDS ? '' : ' (the first 3 minutes, looped)'}.`);
    } catch (err) {
      toast(`Couldn't add that background: ${errText(err)}`);
    } finally {
      if (btn) btn.classList.remove('busy');
    }
  }

  async function removeBackground(id) {
    const b = customBackgrounds.find((x) => x.id === id);
    if (!b || !confirm(`Remove the background “${b.name}”?`)) return;
    const r = await E.store.get('customBackgrounds');
    const list = (Array.isArray(r.customBackgrounds) ? r.customBackgrounds : []).filter((x) => x.id !== id);
    if (settings.backgroundId === id) await E.updateSettings({ backgroundId: 'none' });
    await E.store.set({ customBackgrounds: list });
    await E.store.remove(`bgsound:${id}`);
    if (live.ctx) E.forgetSound(live.ctx, `bg:${id}`);
    toast(`Removed “${b.name}”.`);
  }
  const SLIDERS = ['voiceVolume', 'musicVolume', 'soundVolume', 'monitorVolume', 'backgroundVolume'];

  function renderStatus() {
    const muted = !!settings.micMuted;
    $('statusText').textContent = live.running ? (muted ? 'Live · Muted' : 'Live') : muted ? 'Not live · Muted' : 'Not live';
    $('statusText').parentElement.classList.toggle('muted', muted);
  }

  const showValue = (input) => {
    setFill(input);
    input.nextElementSibling.textContent = `${Math.round(input.value * 100)}%`;
  };

  function renderLive() {
    if (E.player) E.player.render();
    $('discordTip').hidden = !live.running || !!settings.discordTipSeen;
    const btn = $('startBtn');
    btn.textContent = live.starting ? 'Starting…' : live.running ? 'Stop' : 'Start';
    btn.disabled = live.starting;
    btn.classList.toggle('primary', !live.running);
    btn.classList.toggle('live', live.running);
    $('statusDot').classList.toggle('on', live.running);
    renderStatus();
    document.title = live.running ? 'Live · Voice Changer Studio' : 'Voice Changer Studio';
    if (!live.running) {
      $('meterIn').style.width = '0';
      $('meterOut').style.width = '0';
      for (const pad of document.querySelectorAll('.pad[data-id]')) {
        pad.classList.remove('playing');
        pad.style.removeProperty('--p');
      }
    }
    renderHints();
  }

  function renderHints() {
    const label = settings.outputDeviceLabel;
    const routed = label && findDevice('audiooutput', label);
    let out = '';
    let warn = false;
    if (!canSink) {
      out = "This browser can't send audio to a virtual mic. Website mode still works.";
    } else if (!label) {
      const anyVirtual = devices.some((d) => d.kind === 'audiooutput' && isVoiceOutput(d.label));
      out = devices.some((d) => d.kind === 'audiooutput' && d.label)
        ? anyVirtual ? 'Pick your virtual mic above.' : 'No virtual mic found. Open Setup to create one (one-time, free).'
        : isFirefox && md.selectAudioOutput ? 'Press Start, then Choose… to pick your virtual mic.' : 'Press Start to see your devices.';
    } else if (!routed) {
      out = isFirefox && md.selectAudioOutput ? `Press Choose… to reconnect “${label}”.` : `“${label}” isn't connected.`;
      warn = true;
    }
    $('outputHint').textContent = out;
    $('outputHint').classList.toggle('warn', warn);

    let liveHint = '';
    if (live.running && routed) liveHint = `Apps using “${micNameFor(label)}” as their mic can hear you now.`;
    else if (live.running) liveHint = 'Running, but your voice is not being sent to a virtual mic yet.';
    else liveHint = 'Start the voice changer to send your voice to the virtual mic.';
    $('liveHint').textContent = liveHint;

    let music = '';
    if (settings.musicSource === 'device' && live.running && live.musicKey !== `device:${settings.musicDeviceLabel}`) {
      music = `“${settings.musicDeviceLabel}” isn't available right now.`;
    } else if (settings.musicSource === 'none') {
      music = 'Mix music (e.g. Spotify) into your mic. See Setup for how to route it.';
    } else if (!live.running) {
      music = 'Music plays once you press Start.';
    }
    $('musicHint').textContent = music;
  }

  function renderDevices() {
    const named = (kind) => devices.filter((d) => d.kind === kind && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications');
    const fill = (select, options, value) => {
      select.textContent = '';
      for (const [val, text] of options) select.append(el('option', { value: val }, text));
      select.value = options.some(([v]) => v === value) ? value : options[0][0];
    };

    const inputs = named('audioinput');
    const micOpts = [['', 'System default']];
    for (const d of inputs) if (!E.isVirtualDevice(d.label)) micOpts.push([d.label, d.label]);
    if (settings.micDeviceLabel && !micOpts.some(([v]) => v === settings.micDeviceLabel)) {
      micOpts.push([settings.micDeviceLabel, `${settings.micDeviceLabel} (not connected)`]);
    }
    fill($('micDevice'), micOpts, settings.micDeviceLabel);

    const outputs = named('audiooutput');
    const outOpts = [['', 'Nowhere (off)']];
    for (const d of outputs) outOpts.push([d.label, d.label]);
    for (const label of pickedOutputs.keys()) if (!outOpts.some(([v]) => v === label)) outOpts.push([label, label]);
    if (settings.outputDeviceLabel && !outOpts.some(([v]) => v === settings.outputDeviceLabel)) {
      outOpts.push([settings.outputDeviceLabel, `${settings.outputDeviceLabel} (not connected)`]);
    }
    fill($('outputDevice'), outOpts, settings.outputDeviceLabel);
    $('outputDevice').disabled = !canSink;
    $('chooseOutputBtn').hidden = !(isFirefox && md && md.selectAudioOutput);

    const musicOpts = [['none', 'No music']];
    const sorted = [...inputs].sort((a, b) => Number(/music|cable-|blackhole|monitor/i.test(b.label)) - Number(/music|cable-|blackhole|monitor/i.test(a.label)));
    for (const d of sorted) if (!/voicechanger mic|ebvc_voice_mic/i.test(d.label)) musicOpts.push([`device:${d.label}`, d.label]);
    if (canPickTab) musicOpts.push(['tab', 'Share a tab…']);
    const musicValue = settings.musicSource === 'device' ? `device:${settings.musicDeviceLabel}` : settings.musicSource;
    if (settings.musicSource === 'device' && !musicOpts.some(([v]) => v === musicValue)) {
      musicOpts.push([musicValue, `${settings.musicDeviceLabel} (not connected)`]);
    }
    if (settings.musicSource === 'tab' && !canPickTab) musicOpts.push(['tab', 'Shared tab']);
    fill($('musicSource'), musicOpts, musicValue);

    renderHints();
  }

  /* ================= devices ================= */

  async function refreshDevices() {
    if (!md || !md.enumerateDevices) return;
    try {
      devices = await md.enumerateDevices();
    } catch (_) {
      devices = [];
    }
    // First run: pick the virtual mic for the user if we can see one.
    if (!settings.outputDeviceLabel && canSink) {
      const v = devices.find((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && isVoiceOutput(d.label));
      if (v) {
        settings.outputDeviceLabel = v.label;
        E.updateSettings({ outputDeviceLabel: v.label });
      }
    }
    renderDevices();
  }

  async function chooseOutput() {
    try {
      const dev = await md.selectAudioOutput();
      pickedOutputs.set(dev.label, dev.deviceId);
      await E.updateSettings({ outputDeviceLabel: dev.label });
    } catch (err) {
      if (err && err.name !== 'NotAllowedError' && err.name !== 'AbortError') toast(errText(err));
    }
  }

  /* ================= live engine ================= */

  let holdActive = false; // the "hold for voice effect" key is down
  function applyToEngine() {
    if (!live.engine) return;
    const holdMode = !!shortcuts().holdEffect;
    const s = holdMode ? { ...settings, enabled: settings.enabled && holdActive } : settings;
    live.engine.apply(s, editing ? editing.draft : currentVoice());
  }

  async function start() {
    if (live.running || live.starting) return;
    if (!md || !md.getUserMedia) return toast('This browser has no microphone support.');
    live.starting = true;
    renderLive();
    try {
      const ctx = E.createContext();
      await ctx.resume();
      if (settings.smoothPitch !== false) await E.loadPitchWorklet(ctx); // smooth pitch shifter (falls back to the basic one if unavailable)
      let engine = new E.Engine(ctx);
      if (engine.chain.usesWorklet && !(await engine.chain.checkShifter())) {
        // The smooth shifter loaded but isn't answering in this browser: use the basic one instead.
        engine.dispose();
        ctx.__ebvcPitchReady = false;
        engine = new E.Engine(ctx);
        toast('Using the basic pitch shifter in this browser.');
      }
      engine.onsound = (id, playing) => {
        const pad = document.querySelector(`.pad[data-id="${CSS.escape(id)}"]`);
        if (pad && !playing) {
          pad.classList.remove('playing');
          pad.style.removeProperty('--p');
        }
      };
      live.ctx = ctx;
      live.engine = engine;
      applyToEngine();
      if (E.player) E.player.attach(engine); // songs keep playing, now into the call too
      engine.setMonitor(true);
      await openMic();
      live.out = new Audio();
      live.out.srcObject = engine.stream;
      live.running = true;
      await refreshDevices();
      await routeOutput();
      if (settings.musicSource === 'tab') await E.updateSettings({ musicSource: 'none' }); // a tab share can't survive a restart
      else await syncMusic();
      tick();
    } catch (err) {
      stop();
      toast(errText(err));
    } finally {
      live.starting = false;
      renderLive();
    }
  }

  function stop() {
    if ($('tuneStatus')) $('tuneStatus').hidden = true;
    cancelAnimationFrame(live.raf);
    clearMusic();
    if (live.mic) live.mic.getTracks().forEach((t) => t.stop());
    if (live.out) {
      live.out.pause();
      live.out.srcObject = null;
    }
    if (E.player) E.player.detach(); // songs keep playing, just to you
    if (live.engine) live.engine.dispose();
    if (live.ctx) live.ctx.close().catch(() => {});
    Object.assign(live, { running: false, ctx: null, engine: null, mic: null, out: null });
    renderLive();
  }

  async function openMic() {
    const audio = {
      echoCancellation: settings.echoCancellation,
      noiseSuppression: settings.noiseSuppression,
      autoGainControl: settings.autoGainControl,
    };
    const id = findDevice('audioinput', settings.micDeviceLabel);
    if (id) audio.deviceId = { exact: id };
    let stream = await md.getUserMedia({ audio });
    const label = (stream.getAudioTracks()[0] || {}).label || '';
    if (E.isVirtualDevice(label)) {
      // Never feed the virtual mic back into itself — find a real microphone instead.
      stream.getTracks().forEach((t) => t.stop());
      devices = await md.enumerateDevices();
      const real = devices.find((d) => d.kind === 'audioinput' && d.label && !E.isVirtualDevice(d.label)
        && d.deviceId !== 'default' && d.deviceId !== 'communications');
      if (!real) throw new Error('Only a virtual mic was found. Plug in or pick a real microphone.');
      stream = await md.getUserMedia({ audio: { ...audio, deviceId: { exact: real.deviceId } } });
      toast(`Using “${real.label}”. The virtual mic can't be your input.`);
    }
    if (live.mic) live.mic.getTracks().forEach((t) => t.stop());
    live.mic = stream;
    live.engine.setMic(stream);
    stream.getAudioTracks()[0].addEventListener('ended', () => {
      if (live.running && live.mic === stream) toast('Microphone disconnected.');
    });
  }

  async function routeOutput() {
    const out = live.out;
    if (!out) return renderHints();
    const id = findDevice('audiooutput', settings.outputDeviceLabel);
    if (!id || !canSink) {
      out.pause();
      return renderHints();
    }
    try {
      await out.setSinkId(id);
      await out.play();
    } catch (err) {
      out.pause();
      toast(`Couldn't use that output: ${errText(err)}`);
    }
    renderHints();
  }

  function setMusicStream(stream, key) {
    clearMusic();
    live.music = stream;
    live.musicKey = key;
    live.engine.setMusic(stream);
  }

  function clearMusic() {
    musicToken++;
    if (live.music) live.music.getTracks().forEach((t) => t.stop());
    live.music = null;
    live.musicKey = '';
    if (live.engine) live.engine.setMusic(null);
  }

  async function syncMusic() {
    if (!live.running) return renderHints();
    const key = settings.musicSource === 'device' ? `device:${settings.musicDeviceLabel}` : settings.musicSource === 'tab' ? 'tab' : '';
    if (key === live.musicKey) return renderHints();
    if (key === 'tab') return renderHints(); // only set up from a click in pickTab()
    clearMusic();
    const token = musicToken;
    if (key) {
      const id = findDevice('audioinput', settings.musicDeviceLabel);
      if (id) {
        try {
          const stream = await md.getUserMedia({
            audio: { deviceId: { exact: id }, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
          });
          if (token !== musicToken || !live.running) stream.getTracks().forEach((t) => t.stop());
          else setMusicStream(stream, key);
        } catch (err) {
          toast(`Music: ${errText(err)}`);
        }
      }
    }
    renderHints();
  }

  async function pickTab() {
    if (!live.running) {
      toast('Press Start first, then share a tab.');
      return renderDevices();
    }
    try {
      const stream = await md.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        systemAudio: 'include',
        selfBrowserSurface: 'exclude',
      });
      stream.getVideoTracks().forEach((t) => t.stop());
      const track = stream.getAudioTracks()[0];
      if (!track) {
        toast('No audio was shared. Tick “Share tab audio” when you pick the tab.');
        return renderDevices();
      }
      setMusicStream(stream, 'tab');
      track.addEventListener('ended', () => {
        if (live.musicKey === 'tab') {
          clearMusic();
          E.updateSettings({ musicSource: 'none' });
        }
      });
      await E.updateSettings({ musicSource: 'tab' });
    } catch (_) {
      renderDevices(); // cancelled
    }
  }

  const NOTE = (m) => `${E.NOTE_NAMES[((Math.round(m) % 12) + 12) % 12]}${Math.floor(Math.round(m) / 12) - 1}`;
  function renderTuneStatus() {
    const box = $('tuneStatus');
    const chain = live.engine && live.engine.chain;
    const v = editing ? editing.draft : currentVoice();
    if (!live.running || !chain || !(v.autotune > 0.005 || v.tuneRobot > 0.005) || !settings.enabled) { box.hidden = true; return; }
    box.hidden = false;
    const st = chain.tuneStatus;
    const fresh = st.heard !== null && live.ctx.currentTime - st.at < 0.4;
    const shifter = chain.usesAutotuner ? 'real autotune' : chain.usesWorklet ? 'smooth shifter' : 'basic shifter';
    // Every couple of seconds, ask the real autotune how much of your voice it actually tuned.
    if (chain.usesAutotuner && !tuneHealth.asking && performance.now() - tuneHealth.at > 2000) {
      tuneHealth.asking = true;
      chain.autotuneStats().then((s) => {
        tuneHealth.asking = false;
        tuneHealth.at = performance.now();
        tuneHealth.silent = s === null ? tuneHealth.silent + 1 : 0;
        if (s && s.loud > 20) tuneHealth.pct = Math.round((100 * s.tuned) / s.loud);
        else if (s) tuneHealth.pct = null;
      });
    }
    if (!chain.usesAutotuner) { tuneHealth.pct = null; tuneHealth.silent = 0; }
    const pct = tuneHealth.pct !== null ? ` · ${tuneHealth.pct}% of your voice tuned` : '';
    if (tuneHealth.silent >= 2) box.textContent = 'Autotune isn\'t responding in this browser. Turn off Settings → Audio → Smooth pitch shifter to use the basic version.';
    else if (!chain.tuning && !chain.usesAutotuner) box.textContent = `Autotune isn't running (${shifter})`;
    else if (!fresh) box.textContent = `Autotune: listening… sing or hum a note (${shifter}${pct})`;
    else {
      const cents = Math.round((st.heard - Math.round(st.heard)) * 100); // how far off a note you were
      const robot = v.tuneRobot > 0.005 ? ` · robot tune ${Math.round(v.tuneRobot * 100)}%` : '';
      box.textContent = `Autotune: you sang ${NOTE(st.heard)} (${cents > 0 ? '+' : ''}${cents}¢) → snapping to ${NOTE(st.note)}${robot} (${shifter}${pct})`;
    }
  }
  const tuneHealth = { at: 0, asking: false, pct: null, silent: 0 };

  let tuneDemo = null;
  /** Plays a voice sliding up and down, first as it is, then through this voice's autotune. */
  async function playTuneDemo() {
    const btn = $('tuneDemoBtn');
    if (tuneDemo) { tuneDemo.stop(); return; }
    btn.disabled = true;
    btn.textContent = 'Preparing…';
    try {
      const v = editing ? { ...currentVoice(), ...editing.draft } : currentVoice();
      const { buffer, real } = await E.renderTuneDemo(v);
      const ctx = new AudioContext();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination); // your speakers/headphones only, never the call
      const stop = () => { try { src.stop(); } catch (_) { /* already stopped */ } };
      tuneDemo = { stop };
      src.onended = () => { tuneDemo = null; ctx.close(); btn.textContent = '▶ Hear what autotune does'; };
      src.start();
      btn.disabled = false;
      btn.textContent = '■ Stop (first natural, then autotuned)';
      if (!real) toast('The real autotune isn\'t available in this browser, so the example may sound the same twice. Check Settings → Audio → Smooth pitch shifter.');
    } catch (err) {
      tuneDemo = null;
      btn.disabled = false;
      btn.textContent = '▶ Hear what autotune does';
      toast(errText(err));
    }
  }

  function tick() {
    if (!live.running) return;
    tick.n = (tick.n || 0) + 1;
    if (tick.n % 6 === 0) renderTuneStatus(); // ~10 times a second
    if (tick.n % 3 === 0) renderGateMeter();
    $('meterIn').style.width = `${live.engine.level('in') * 100}%`;
    $('meterOut').style.width = `${live.engine.level('out') * 100}%`;
    for (const pad of document.querySelectorAll('.pad[data-id]')) {
      const p = live.engine.soundProgress(pad.dataset.id);
      pad.classList.toggle('playing', p >= 0);
      if (p >= 0) pad.style.setProperty('--p', p);
    }
    live.raf = requestAnimationFrame(tick);
  }

  /* ================= soundboard ================= */

  async function decoded(ctx, id) {
    let pending = E.cachedSound(ctx, id);
    if (!pending) {
      const data = await E.loadSoundData(id);
      if (!data) return null;
      pending = E.decodeSound(ctx, id, data);
    }
    try {
      return await pending;
    } catch (_) {
      toast("Couldn't play that sound.");
      return null;
    }
  }

  /** Pressing a pad plays it on every live voice changer (this Studio + website tabs). */
  function playSound(id) {
    E.sendCommand({ type: 'play', id });
    if (!live.running) previewSound(id); // not live: just let the user hear it
  }

  async function previewSound(id) {
    const meta = sounds.find((s) => s.id === id);
    if (!meta) return;
    if (!preview) preview = { ctx: E.createContext(), sources: new Set() };
    const { ctx } = preview;
    await ctx.resume();
    const buf = await decoded(ctx, id);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = (meta.volume ?? 1) * settings.soundVolume;
    src.connect(g).connect(ctx.destination);
    src.onended = () => preview && preview.sources.delete(src);
    preview.sources.add(src);
    src.start();
  }

  function stopAll() {
    E.sendCommand({ type: 'stop' });
    if (preview) {
      for (const s of preview.sources) {
        try { s.stop(); } catch (_) { /* done */ }
      }
      preview.sources.clear();
    }
  }

  async function handleCommand(cmd) {
    if (!cmd || !live.running) return;
    if (cmd.type === 'stop') return live.engine.stopSounds();
    if (cmd.type !== 'play') return;
    const meta = sounds.find((s) => s.id === cmd.id);
    if (!meta) return;
    const ctx = live.ctx;
    const buf = await decoded(ctx, cmd.id);
    if (buf && live.running && live.ctx === ctx) live.engine.playSound(cmd.id, buf, soundOpts(meta));
  }

  const soundOpts = (meta) => ({ volume: meta.volume ?? 1, mode: meta.mode || 'restart', loop: !!meta.loop, target: meta.target || 'all' });

  const cleanName = (file) => file.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'Sound';
  // The file's type decides (".webm" can be audio or video); with no type, video extensions count as video.
  const isVideoFile = (f) => (f.type ? f.type.startsWith('video/') : /\.(mp4|m4v|mov|mkv|avi|webm)$/i.test(f.name));
  const isAudioFile = (f) => (f.type ? f.type.startsWith('audio/') : /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i.test(f.name));
  const MAX_INPUT_MB = 300; // videos can be big; only the trimmed audio is kept
  const MAX_CLIP_SECONDS = 60;
  const fmtTime = (t) => {
    const m = Math.floor(t / 60);
    const sec = t - m * 60;
    return `${m}:${sec < 10 ? '0' : ''}${sec.toFixed(2)}`;
  };

  /** Decode any audio file, or the audio track of a video (MP4, WebM…). */
  const decodeFile = (bytes) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes);

  /** Mono 16-bit WAV of [start, end] seconds, with tiny fades so the cut never clicks. */
  function encodeWav(buffer, start, end) {
    const rate = buffer.sampleRate;
    const s0 = Math.max(0, Math.floor(start * rate));
    const s1 = Math.min(buffer.length, Math.floor(end * rate));
    const n = Math.max(0, s1 - s0);
    const channels = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
    const fade = Math.min(Math.floor(rate * 0.005), Math.floor(n / 2));
    const out = new ArrayBuffer(44 + n * 2);
    const v = new DataView(out);
    const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      let x = 0;
      for (const ch of channels) x += ch[s0 + i];
      x /= channels.length;
      if (i < fade) x *= i / fade;
      else if (i >= n - fade) x *= (n - 1 - i) / fade;
      v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true);
    }
    return out;
  }

  /* ---------- trimmer dialog ---------- */

  const TRIM_PAD = 10; // px of breathing room so the handles at the very ends stay visible
  let trim = null; // { buffer, start, end, keepable, resolve, result, peaks, play }

  function openTrimmer({ title, name, buffer, keepable = false, saveLabel = 'Add sound', queue = '' }) {
    return new Promise((resolve) => {
      const dur = buffer.duration;
      trim = { buffer, start: 0, end: Math.min(dur, MAX_CLIP_SECONDS), keepable, resolve, result: null, peaks: null, play: null };
      $('trimTitle').textContent = title;
      $('trimName').value = name;
      $('trimSaveBtn').textContent = saveLabel;
      $('trimQueue').textContent = queue;
      $('trimCancelBtn').textContent = queue ? 'Skip' : 'Cancel';
      for (const id of ['trimStart', 'trimEnd']) $(id).max = dur.toFixed(2);
      $('trimDlg').showModal();
      updateTrim();
    });
  }

  /** True when the whole original file is kept and it can be stored as-is (no re-encoding). */
  const trimKeepsOriginal = () => trim.keepable && trim.start <= 0.005 && trim.end >= trim.buffer.duration - 0.005;

  function updateTrim() {
    const t = trim;
    const len = t.end - t.start;
    if (document.activeElement !== $('trimStart')) $('trimStart').value = t.start.toFixed(2);
    if (document.activeElement !== $('trimEnd')) $('trimEnd').value = t.end.toFixed(2);
    $('trimLength').textContent = `${fmtTime(len)} of ${fmtTime(t.buffer.duration)}`;
    const tooLong = len > MAX_CLIP_SECONDS + 0.005 && !trimKeepsOriginal();
    let hint = 'Drag the handles (or type times) to keep only part of the sound.';
    if (tooLong) hint = `Pick ${MAX_CLIP_SECONDS} seconds or less to save it.`;
    else if (t.buffer.duration > MAX_CLIP_SECONDS && t.start === 0 && Math.abs(t.end - MAX_CLIP_SECONDS) < 0.005) {
      hint = `This is longer than ${MAX_CLIP_SECONDS} seconds, so the first ${MAX_CLIP_SECONDS} are selected. Drag to pick a different part.`;
    }
    $('trimHint').textContent = hint;
    $('trimHint').classList.toggle('warn', tooLong);
    $('trimSaveBtn').disabled = tooLong || len < 0.05;
    drawWave();
  }

  function drawWave() {
    const canvas = $('trimCanvas');
    const t = trim;
    if (!t || !canvas.clientWidth) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const PAD = TRIM_PAD;
    const iw = Math.max(1, w - PAD * 2);
    if (!t.peaks || t.peaks.length !== iw) {
      // max level per pixel column, across channels
      const peaks = new Float32Array(iw);
      const per = t.buffer.length / iw;
      for (let c = 0; c < t.buffer.numberOfChannels; c++) {
        const d = t.buffer.getChannelData(c);
        for (let x = 0; x < iw; x++) {
          const a = Math.floor(x * per);
          const b = Math.min(d.length, Math.floor((x + 1) * per));
          const stride = Math.max(1, Math.floor((b - a) / 200)); // sample long columns sparsely
          let m = peaks[x];
          for (let i = a; i < b; i += stride) { const v = Math.abs(d[i]); if (v > m) m = v; }
          peaks[x] = m;
        }
      }
      let top = 0;
      for (const p of peaks) top = Math.max(top, p);
      if (top > 0) for (let x = 0; x < iw; x++) peaks[x] /= top;
      t.peaks = peaks;
    }
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue('--accent').trim();
    const dim = css.getPropertyValue('--border-strong').trim();
    const text = css.getPropertyValue('--text').trim();
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const dur = t.buffer.duration;
    const sx = PAD + (t.start / dur) * iw;
    const ex = PAD + (t.end / dur) * iw;
    const mid = h / 2;
    for (let i = 0; i < iw; i++) {
      const x = PAD + i;
      const amp = Math.max(1, t.peaks[i] * (h / 2 - 10));
      g.fillStyle = x >= sx && x <= ex ? accent : dim;
      g.fillRect(x, mid - amp, 1, amp * 2);
    }
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(0, 0, sx, h);
    g.fillRect(ex, 0, w - ex, h);
    for (const x of [sx, ex]) {
      g.fillStyle = accent;
      g.fillRect(Math.round(x) - 1, 0, 2, h);
      g.beginPath();
      g.roundRect(Math.round(x) - 6, mid - 14, 12, 28, 4);
      g.fill();
    }
    if (t.play) {
      const px = PAD + ((t.play.offset + (t.play.ctx.currentTime - t.play.at)) / dur) * iw;
      g.fillStyle = text;
      g.fillRect(Math.round(px), 0, 1, h);
    }
  }

  function stopTrimPlay() {
    if (!trim || !trim.play) return;
    try { trim.play.src.stop(); } catch (_) { /* done */ }
    cancelAnimationFrame(trim.play.raf);
    trim.play = null;
    $('trimPlayBtn').textContent = 'Play';
    drawWave();
  }

  async function toggleTrimPlay() {
    if (!trim) return;
    if (trim.play) return stopTrimPlay();
    if (!preview) preview = { ctx: E.createContext(), sources: new Set() };
    const ctx = preview.ctx;
    await ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = trim.buffer;
    src.connect(ctx.destination);
    const play = { src, ctx, at: ctx.currentTime, offset: trim.start, raf: 0 };
    src.onended = () => { if (trim && trim.play === play) stopTrimPlay(); };
    src.start(0, trim.start, trim.end - trim.start);
    trim.play = play;
    $('trimPlayBtn').textContent = 'Stop';
    const loop = () => {
      if (!trim || trim.play !== play) return;
      drawWave();
      play.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  function bindTrimmer() {
    const canvas = $('trimCanvas');
    let dragging = null;
    const timeAt = (e) => {
      const r = canvas.getBoundingClientRect();
      return Math.min(1, Math.max(0, (e.clientX - r.left - TRIM_PAD) / (r.width - TRIM_PAD * 2))) * trim.buffer.duration;
    };
    const setEdge = (edge, time) => {
      const minLen = 0.05;
      if (edge === 'start') trim.start = Math.max(0, Math.min(time, trim.end - minLen));
      else trim.end = Math.min(trim.buffer.duration, Math.max(time, trim.start + minLen));
      stopTrimPlay();
      updateTrim();
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!trim) return;
      const time = timeAt(e);
      dragging = Math.abs(time - trim.start) <= Math.abs(time - trim.end) ? 'start' : 'end';
      canvas.setPointerCapture(e.pointerId);
      setEdge(dragging, time);
    });
    canvas.addEventListener('pointermove', (e) => { if (dragging && trim) setEdge(dragging, timeAt(e)); });
    const end = () => { dragging = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);

    for (const [id, edge] of [['trimStart', 'start'], ['trimEnd', 'end']]) {
      $(id).addEventListener('change', (e) => {
        const v = Number(e.target.value);
        if (trim && Number.isFinite(v)) setEdge(edge, v);
      });
    }
    $('trimAllBtn').addEventListener('click', () => {
      trim.start = 0;
      trim.end = trim.buffer.duration;
      stopTrimPlay();
      updateTrim();
    });
    $('trimPlayBtn').addEventListener('click', toggleTrimPlay);
    $('trimForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if ($('trimSaveBtn').disabled) return;
      trim.result = { name: $('trimName').value.trim().slice(0, 40), start: trim.start, end: trim.end, keepOriginal: trimKeepsOriginal() };
      $('trimDlg').close();
    });
    $('trimDlg').addEventListener('close', () => {
      if (!trim) return;
      stopTrimPlay();
      const { resolve, result } = trim;
      trim = null;
      resolve(result);
    });
    window.addEventListener('resize', () => { if (trim) drawWave(); });
  }

  /* ---------- adding & trimming sounds ---------- */

  async function appendSound(entry) {
    const r = await E.store.get('sounds');
    await E.store.set({ sounds: [...(Array.isArray(r.sounds) ? r.sounds : []), entry] });
  }

  /** Add files one at a time; files dropped while the trimmer is open wait their turn. */
  let addQueue = Promise.resolve();
  function addSoundFiles(fileList, opts = {}) {
    const files = [...fileList];
    addQueue = addQueue.then(() => addSoundFilesNow(files, opts)).catch((err) => toast(errText(err)));
    return addQueue;
  }

  async function addSoundFilesNow(fileList, opts = {}) {
    const files = [...fileList].filter((f) => {
      if (isAudioFile(f) || isVideoFile(f)) return true;
      toast(`“${f.name}” isn't an audio or video file.`);
      return false;
    });
    let added = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const video = isVideoFile(f);
      if (f.size > MAX_INPUT_MB * 1024 * 1024) {
        toast(`“${f.name}” is too big (max ${MAX_INPUT_MB} MB).`);
        continue;
      }
      if (video || f.size > 20 * 1024 * 1024) toast(`Reading “${f.name}”…`);
      const bytes = await f.arrayBuffer();
      let buffer;
      try {
        buffer = await decodeFile(bytes.slice(0));
      } catch (_) {
        toast(video ? `Couldn't find any audio in “${f.name}”. MP4 and WebM work best.` : `Couldn't read “${f.name}”.`);
        continue;
      }
      const result = await openTrimmer({
        title: opts.title || (video ? 'Add sound from video' : 'Add sound'),
        name: opts.name || cleanName(f.name),
        buffer,
        keepable: !video && f.size <= MAX_SOUND_MB * 1024 * 1024,
        queue: files.length > 1 ? `${i + 1} of ${files.length}` : '',
      });
      if (!result) continue;
      const data = result.keepOriginal
        ? { mime: f.type || 'audio/mpeg', data: E.bufferToBase64(bytes) }
        : { mime: 'audio/wav', data: E.bufferToBase64(encodeWav(buffer, result.start, result.end)) };
      const id = E.uid('s');
      await E.store.set({ [`sound:${id}`]: data });
      await appendSound({ id, name: result.name || opts.name || cleanName(f.name), volume: 1, key: '' });
      added++;
    }
    if (added) toast(`Added ${added} sound${added > 1 ? 's' : ''}.`);
  }

  /* ---------- from YouTube (extension only) ---------- */

  /** Video id (+ start time) from any common YouTube link, or null. */
  function parseYouTube(text) {
    let u;
    try {
      u = new URL(String(text).trim());
    } catch (_) {
      return null;
    }
    const hostOk = /(^|\.)youtube\.com$|^youtu\.be$|(^|\.)youtube-nocookie\.com$/i.test(u.hostname);
    if (!hostOk) return null;
    let id = null;
    if (/^youtu\.be$/i.test(u.hostname)) id = u.pathname.slice(1).split('/')[0];
    else if (u.searchParams.get('v')) id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]+)/);
      if (m) id = m[1];
    }
    if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
    const t = parseInt(u.searchParams.get('t') || u.searchParams.get('start') || '', 10);
    return { id, start: Number.isFinite(t) && t > 0 ? t : 0 };
  }

  function openYouTubeDialog(prefill = '') {
    $('ytUrl').value = prefill;
    $('ytNote').hidden = E.store.isExtension;
    $('ytOpenBtn').disabled = !E.store.isExtension;
    $('ytDlg').showModal();
    $('ytUrl').focus();
  }

  async function openYouTube(text) {
    const yt = parseYouTube(text);
    if (!yt) return toast("That doesn't look like a YouTube link.");
    if (!E.store.isExtension) return openYouTubeDialog(text);
    await E.store.set({ ytRequest: { videoId: yt.id, at: Date.now() } });
    await E.ext.tabs.create({ url: `https://www.youtube.com/watch?v=${encodeURIComponent(yt.id)}${yt.start ? `&t=${yt.start}s` : ''}` });
  }

  /** A clip recorded on YouTube arrived: open it in the trim window. */
  let lastClip = 0;
  async function takeYouTubeClip(clip) {
    if (!clip || !clip.data || clip.n === lastClip) return;
    lastClip = clip.n;
    await E.store.remove('ytClip');
    const type = (clip.mime || 'audio/webm').split(';')[0];
    const file = new File([E.base64ToBuffer(clip.data)], `youtube.${type.includes('ogg') ? 'ogg' : 'webm'}`, { type });
    addSoundFiles([file], { title: 'Add sound from YouTube', name: clip.name || 'YouTube clip' });
  }

  /** Re-trim a sound that's already on the soundboard. */
  async function trimExistingSound(id) {
    const s = sounds.find((x) => x.id === id);
    if (!s) return;
    $('soundDlg').close();
    let buffer;
    try {
      buffer = await decodeFile(await E.loadSoundData(id));
    } catch (_) {
      return toast("Couldn't read that sound.");
    }
    const result = await openTrimmer({ title: 'Trim sound', name: s.name, buffer, saveLabel: 'Save' });
    if (!result) return;
    const name = result.name || s.name;
    const whole = result.start <= 0.005 && result.end >= buffer.duration - 0.005;
    if (whole) {
      await E.store.set({ sounds: sounds.map((x) => (x.id === id ? { ...x, name } : x)) });
      return;
    }
    // New id, so tabs that cached the old audio fetch the new version.
    const newId = E.uid('s');
    await E.store.set({ [`sound:${newId}`]: { mime: 'audio/wav', data: E.bufferToBase64(encodeWav(buffer, result.start, result.end)) } });
    const r = await E.store.get('sounds');
    const list = (Array.isArray(r.sounds) ? r.sounds : sounds).map((x) => (x.id === id ? { ...x, id: newId, name } : x));
    await E.store.set({ sounds: list });
    await E.store.remove(`sound:${id}`);
    if (live.ctx) E.forgetSound(live.ctx, id);
    if (preview) E.forgetSound(preview.ctx, id);
    toast(`Trimmed “${name}”.`);
  }

  function openSoundEditor(id) {
    const s = sounds.find((x) => x.id === id);
    if (!s) return;
    editingSoundId = id;
    $('soundName').value = s.name;
    $('soundVol').value = s.volume ?? 1;
    showValue($('soundVol'));
    $('soundCat').value = s.cat || '';
    $('soundMode').value = s.mode || 'restart';
    $('soundTarget').value = s.target || 'all';
    $('soundLoop').checked = !!s.loop;
    editingSoundKey = normCombo(s.key);
    $('soundKeyField').textContent = '';
    $('soundKeyField').append(keyRecorder({ value: editingSoundKey, onChange: (c) => { editingSoundKey = c; } }));
    const index = sounds.indexOf(s);
    $('soundSlot').textContent = index < 8 && E.store.isExtension
      ? `This is sound ${index + 1}, so it can also have a browser-wide shortcut. See Settings → Shortcuts.`
      : '';
    $('soundDlg').showModal();
  }

  async function saveSound() {
    const id = editingSoundId;
    const s = sounds.find((x) => x.id === id);
    if (!s) return;
    const patch = {
      name: $('soundName').value.trim().slice(0, 40) || s.name,
      volume: Number($('soundVol').value),
      cat: $('soundCat').value.trim().slice(0, 24),
      mode: $('soundMode').value,
      target: $('soundTarget').value,
      loop: $('soundLoop').checked,
    };
    await E.store.set({ sounds: sounds.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
    if (editingSoundKey !== normCombo(s.key)) await setBinding({ type: 'sound', id }, editingSoundKey);
  }

  async function removeSound(id) {
    const s = sounds.find((x) => x.id === id);
    if (!s || !confirm(`Remove “${s.name}” from the soundboard?`)) return;
    if ($('soundDlg').open) $('soundDlg').close();
    await E.store.set({ sounds: sounds.filter((x) => x.id !== id) });
    await E.store.remove(`sound:${id}`);
    if (live.ctx) E.forgetSound(live.ctx, id);
    if (preview) E.forgetSound(preview.ctx, id);
    toast(`Removed “${s.name}”.`);
  }

  /* ================= voice editor ================= */

  const formatParam = (p, v) => {
    switch (p.unit) {
      case 'st': return v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v)} st`;
      case 'dB': return v === 0 ? '0 dB' : `${v > 0 ? '+' : '−'}${Math.abs(v)} dB`;
      case 'Hz':
        if ((p.key === 'lowCut' && v <= p.min) || (p.key === 'highCut' && v >= p.max)) return 'off';
        return v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`;
      case 's': return `${v.toFixed(2)} s`;
      case 'note': return E.NOTE_NAMES[Math.round(v)] || 'C';
      case 'scale': return E.SCALE_NAMES[Math.round(v)] || E.SCALE_NAMES[0];
      default: return `${Math.round(v * 100)}%`;
    }
  };
  const LOG_STEPS = 1000;
  const toSlider = (p, v) => (p.scale === 'log' ? Math.round((Math.log(v / p.min) / Math.log(p.max / p.min)) * LOG_STEPS) : v);
  const fromSlider = (p, s) => {
    if (p.scale !== 'log') return Number(s);
    const v = p.min * Math.pow(p.max / p.min, s / LOG_STEPS);
    return Math.round(v);
  };

  function buildEditorBody() {
    const body = $('editorBody');
    body.textContent = '';
    if (!live.running || !settings.hearSelf) {
      body.append(el('p', { class: 'hint', style: 'margin-bottom:14px' },
        live.running ? 'Turn on “Hear myself” in Mix to preview while you edit.' : 'Press Start and turn on “Hear myself” to preview while you edit.'));
    }
    const groups = new Map();
    for (const p of E.VOICE_PARAMS) {
      if (!groups.has(p.group)) groups.set(p.group, []);
      groups.get(p.group).push(p);
    }
    for (const [group, params] of groups) {
      const g = el('div', { class: 'group' }, el('h4', {}, group));
      for (const p of params) {
        const input = el('input', {
          type: 'range', id: `p_${p.key}`,
          min: p.scale === 'log' ? 0 : p.min, max: p.scale === 'log' ? LOG_STEPS : p.max, step: p.scale === 'log' ? 1 : p.step,
        });
        input.value = toSlider(p, editing.draft[p.key]);
        const out = el('output', {}, formatParam(p, editing.draft[p.key]));
        setFill(input);
        input.addEventListener('input', () => {
          const v = fromSlider(p, input.value);
          editing.draft[p.key] = v;
          out.textContent = formatParam(p, v);
          setFill(input);
          applyToEngine();
          renderHero();
        });
        input.addEventListener('dblclick', () => {
          input.value = toSlider(p, p.def);
          input.dispatchEvent(new Event('input'));
        });
        g.append(el('div', { class: 'slider-row' }, el('label', { for: input.id }, p.label), input, out));
      }
      body.append(g);
    }
  }

  function openEditor(voice, isNew) {
    const isCustom = !isNew && !voice.builtin && customVoices.some((v) => v.id === voice.id);
    editing = { draft: { ...E.VOICE_DEFAULTS, ...voice }, id: isCustom ? voice.id : null };
    $('voiceName').value = isNew ? 'My voice' : isCustom ? voice.name : `${voice.name} (custom)`;
    $('deleteVoiceBtn').hidden = !isCustom;
    $('saveVoiceBtn').textContent = isCustom ? 'Save' : 'Save voice';
    buildEditorBody();
    $('editorDlg').showModal();
    applyToEngine();
  }

  async function saveVoice() {
    const voice = E.normalizeVoice({ ...editing.draft, name: $('voiceName').value, id: editing.id || E.uid('v') });
    const exists = customVoices.some((v) => v.id === voice.id);
    const list = exists ? customVoices.map((v) => (v.id === voice.id ? voice : v)) : [...customVoices, voice];
    editing = null;
    await E.store.set({ customVoices: list });
    await E.updateSettings({ voiceId: voice.id, enabled: true, ...(exists || isPinned(voice.id) ? {} : { pinnedVoices: [...pinnedIds(), voice.id] }) });
    toast(`Saved “${voice.name}”.`);
  }

  async function removeVoice(id) {
    const v = customVoices.find((x) => x.id === id);
    if (!v || !confirm(`Remove the voice “${v.name}”?`)) return;
    if ($('editorDlg').open) {
      editing = null;
      $('editorDlg').close();
    }
    await E.store.set({ customVoices: customVoices.filter((x) => x.id !== id) });
    await E.updateSettings({ pinnedVoices: pinnedIds().filter((x) => x !== id), ...(settings.voiceId === id ? { voiceId: 'natural' } : {}) });
    toast(`Removed “${v.name}”.`);
  }

  /* ---------- sharing ---------- */

  const voicePayload = (v) => {
    const out = { name: v.name };
    for (const p of E.VOICE_PARAMS) out[p.key] = v[p.key];
    return out;
  };
  const shareCode = (v) => `EBVC1:${E.bufferToBase64(new TextEncoder().encode(JSON.stringify(voicePayload(v))))}`;

  function parseVoices(text) {
    const codes = text.match(/EBVC1:[A-Za-z0-9+/=]+/g);
    let items;
    if (codes) {
      items = codes.map((c) => JSON.parse(new TextDecoder().decode(E.base64ToBuffer(c.slice(6)))));
    } else {
      const data = JSON.parse(text);
      items = Array.isArray(data) ? data : Array.isArray(data && data.voices) ? data.voices : [data];
    }
    return items.filter((x) => x && typeof x === 'object').map((x) => E.normalizeVoice({ ...x, id: undefined }));
  }

  async function importVoices(text) {
    let voices;
    try {
      voices = parseVoices(text.trim());
    } catch (_) {
      return toast("That doesn't look like a voice share code or voice file.");
    }
    if (!voices.length) return toast('No voices found.');
    await E.store.set({ customVoices: [...customVoices, ...voices] });
    await E.updateSettings({ voiceId: voices[voices.length - 1].id, enabled: true, pinnedVoices: [...pinnedIds(), ...voices.map((v) => v.id)] });
    $('importDlg').close();
    $('importText').value = '';
    toast(`Imported ${voices.length} voice${voices.length > 1 ? 's' : ''}.`);
  }

  /* ================= setup guide ================= */

  function detectOS() {
    const p = `${(navigator.userAgentData && navigator.userAgentData.platform) || ''} ${navigator.platform || ''} ${navigator.userAgent}`;
    if (/android|iphone|ipad/i.test(p)) return 'web';
    if (/linux|x11|cros/i.test(p)) return 'linux';
    if (/win/i.test(p)) return 'windows';
    if (/mac/i.test(p)) return 'mac';
    return 'web';
  }

  function showGuide(os) {
    for (const b of document.querySelectorAll('#osTabs button')) b.classList.toggle('active', b.dataset.os === os);
    for (const s of document.querySelectorAll('[data-guide]')) s.classList.toggle('active', s.dataset.guide === os);
  }

  function openSetup() {
    showGuide(detectOS());
    $('setupDlg').showModal();
  }

  /* ================= keyboard shortcuts & settings ================= */

  let recordingKeys = false; // a "press keys" box is listening
  const KEY_NAMES = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Esc: 'Escape' };
  const KEY_LABELS = { Escape: 'Esc', Up: '↑', Down: '↓', Left: '←', Right: '→', Meta: '⌘', Space: 'Space' };
  const MODIFIERS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'OS', 'Fn']);

  /** "Shift+V", "Ctrl+Alt+1", "Escape"… from a key press (layout-independent letters/digits). */
  function comboFromEvent(e) {
    if (MODIFIERS.has(e.key)) return '';
    let key;
    if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
    else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
    else if (/^Numpad\d$/.test(e.code)) key = `Num${e.code.slice(6)}`;
    else if (KEY_NAMES[e.key]) key = KEY_NAMES[e.key];
    else if (e.key && e.key.length === 1) key = e.key.toUpperCase();
    else key = e.key || '';
    if (!key || key === 'Unidentified' || key === 'Dead') return '';
    const parts = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    if (e.metaKey) parts.push('Meta');
    parts.push(key);
    return parts.join('+');
  }
  /** Old sound keys were single lowercase characters ("h"); shortcuts are "H". */
  const normCombo = (k) => (!k ? '' : k.length === 1 ? k.toUpperCase() : k);
  const comboText = (c) => (c ? c.split('+').map((p) => KEY_LABELS[p] || p).join('+') : 'not set');

  const ACTIONS = [
    { id: 'toggleEffect', label: 'Voice effect on/off', run: () => E.updateSettings({ enabled: !settings.enabled }) },
    { id: 'nextVoice', label: 'Next voice', run: () => cycleVoice(1) },
    { id: 'prevVoice', label: 'Previous voice', run: () => cycleVoice(-1) },
    { id: 'randomVoice', label: 'Random voice', run: () => randomVoice() },
    { id: 'muteMic', label: 'Mute / unmute mic', run: () => E.updateSettings({ micMuted: !settings.micMuted }) },
    { id: 'stopSounds', label: 'Stop all sounds', run: () => stopAll() },
    { id: 'startStop', label: 'Start / Stop the voice changer', run: () => (live.running ? stop() : start()) },
    { id: 'holdEffect', label: 'Hold for voice effect (push-to-change)', hint: 'When set, the voice effect is only on while you hold this key.', run: () => {} },
  ];
  const shortcuts = () => ({ ...E.DEFAULT_SETTINGS.shortcuts, ...(settings.shortcuts || {}) });

  function cycleVoice(dir) {
    const all = E.allVoices(customVoices);
    const i = all.findIndex((v) => v.id === settings.voiceId);
    const next = all[(i + dir + all.length) % all.length];
    E.updateSettings({ voiceId: next.id, enabled: true });
    toast(`Voice: ${next.name}`);
  }

  /** A "press keys" box. onChange(combo) gets '' when cleared. */
  function keyRecorder({ value = '', onChange, validate, readOnly = false, label = 'Shortcut' }) {
    let current = value;
    let listening = false;
    const btn = el('button', { type: 'button', class: 'kbd-rec', 'aria-label': label });
    const show = () => {
      btn.textContent = '';
      btn.classList.toggle('listening', listening);
      if (listening) return btn.append('Press keys…');
      if (!current) return btn.append(el('span', { class: 'none' }, 'Not set'));
      current.split('+').forEach((p, i) => {
        if (i) btn.append(el('span', { class: 'kbd-plus' }, '+'));
        btn.append(el('kbd', {}, KEY_LABELS[p] || p));
      });
    };
    const setListening = (on) => {
      listening = on;
      recordingKeys = on;
      show();
    };
    if (readOnly) btn.disabled = true;
    btn.addEventListener('click', () => {
      if (readOnly) return;
      btn.focus();
      setListening(!listening);
    });
    btn.addEventListener('blur', () => { if (listening) setListening(false); });
    btn.addEventListener('keydown', async (e) => {
      if (!listening) return;
      if (e.key === 'Tab') return setListening(false);
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) return setListening(false);
      let combo = comboFromEvent(e);
      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) combo = '';
      else if (!combo) return; // only a modifier so far
      const problem = combo && validate ? validate(combo) : '';
      if (problem) return toast(problem);
      const previous = current;
      current = combo;
      setListening(false); // stop listening first so the lists can refresh with the new key
      const ok = await onChange(combo);
      if (ok === false) {
        current = previous;
        show();
      }
    });
    btn.setValue = (v) => { current = v; show(); };
    show();
    return btn;
  }

  /** Give a combo to one action, voice or sound, taking it away from anything else that had it. */
  async function setBinding(owner, combo) {
    const sc = shortcuts();
    const vk = { ...(settings.voiceKeys || {}) };
    let list = sounds;
    const taken = [];
    if (combo) {
      for (const a of ACTIONS) {
        if (sc[a.id] === combo && !(owner.type === 'action' && owner.id === a.id)) { sc[a.id] = ''; taken.push(a.label); }
      }
      for (const [vid, c] of Object.entries(vk)) {
        if (c === combo && !(owner.type === 'voice' && owner.id === vid)) { delete vk[vid]; taken.push(`“${E.findVoice(vid, customVoices).name}”`); }
      }
      list = list.map((x) => {
        if (normCombo(x.key) === combo && !(owner.type === 'sound' && owner.id === x.id)) { taken.push(`“${x.name}”`); return { ...x, key: '' }; }
        return x;
      });
    }
    if (owner.type === 'action') sc[owner.id] = combo;
    else if (owner.type === 'voice') { if (combo) vk[owner.id] = combo; else delete vk[owner.id]; }
    else list = list.map((x) => (x.id === owner.id ? { ...x, key: combo } : x));
    if (list !== sounds) await E.store.set({ sounds: list });
    await E.updateSettings({ shortcuts: sc, voiceKeys: vk });
    if (taken.length) toast(`${comboText(combo)} was used for ${taken.join(', ')}. It's moved here now.`);
  }

  function renderTabShortcuts() {
    const sc = shortcuts();
    const wrap = $('tabShortcuts');
    wrap.textContent = '';
    for (const a of ACTIONS) {
      const def = E.DEFAULT_SETTINGS.shortcuts[a.id] || '';
      const controls = el('div', { class: 'controls' },
        keyRecorder({ value: sc[a.id], label: `Shortcut for ${a.label}`, onChange: (c) => setBinding({ type: 'action', id: a.id }, c) }));
      if (sc[a.id] !== def) {
        controls.append(el('button', { type: 'button', class: 'btn ghost sm', title: `Back to ${comboText(def)}`, onclick: () => setBinding({ type: 'action', id: a.id }, def) }, 'Reset'));
      }
      const label = a.hint ? el('div', {}, el('div', { class: 'set-label' }, a.label), el('div', { class: 'hint' }, a.hint)) : el('div', { class: 'set-label' }, a.label);
      wrap.append(el('div', { class: 'set-row', 'data-action': a.id }, label, controls));
    }
  }

  function renderVoiceShortcuts() {
    const wrap = $('voiceShortcuts');
    wrap.textContent = '';
    const all = E.allVoices(customVoices);
    const vk = settings.voiceKeys || {};
    const list = pinnedIds().map((id) => all.find((v) => v.id === id)).filter(Boolean);
    for (const v of all) if (vk[v.id] && !list.includes(v)) list.push(v); // voices with keys stay listed
    if (!list.length) return wrap.append(el('div', { class: 'set-empty' }, 'Pin voices in the Voice library to give them keys.'));
    for (const v of list) {
      wrap.append(el('div', { class: 'set-row', 'data-voice': v.id }, el('div', { class: 'set-label' }, v.name),
        el('div', { class: 'controls' }, keyRecorder({ value: vk[v.id] || '', label: `Key for ${v.name}`, onChange: (c) => setBinding({ type: 'voice', id: v.id }, c) }))));
    }
  }

  function renderSoundShortcuts() {
    const wrap = $('soundShortcuts');
    wrap.textContent = '';
    if (!sounds.length) return wrap.append(el('div', { class: 'set-empty' }, 'No sounds yet. Add some to the soundboard first.'));
    for (const snd of sounds) {
      wrap.append(el('div', { class: 'set-row', 'data-sound': snd.id }, el('div', { class: 'set-label' }, snd.name),
        el('div', { class: 'controls' }, keyRecorder({ value: normCombo(snd.key), label: `Key for ${snd.name}`, onChange: (c) => setBinding({ type: 'sound', id: snd.id }, c) }))));
    }
  }

  /** Firefox only accepts certain browser-wide shortcuts. */
  function browserShortcutProblem(combo) {
    const parts = combo.split('+');
    const key = parts.pop();
    if (!parts.includes('Ctrl') && !parts.includes('Alt') && !parts.includes('Meta')) return 'Browser-wide shortcuts need Ctrl or Alt, like Alt+Shift+V.';
    if (!/^([A-Z0-9]|F([1-9]|1[0-2])|Comma|Period|Home|End|PageUp|PageDown|Space|Insert|Delete|Up|Down|Left|Right|[,.])$/.test(key)) {
      return 'Use a letter, number, F1–F12, Space or an arrow key.';
    }
    return '';
  }
  const toFirefoxShortcut = (combo) => combo.split('+').map((p) => ({ Meta: 'Command', ',': 'Comma', '.': 'Period' }[p] || p)).join('+');
  const fromBrowserShortcut = (sc) => (sc || '').replace(/Command|⌘/g, 'Meta').replace(/MacCtrl/g, 'Ctrl').replace(/Comma/g, ',').replace(/Period/g, '.');

  async function renderBrowserShortcuts() {
    const api = E.ext;
    const has = !!(api && api.commands && api.commands.getAll);
    $('browserShortcutsBox').hidden = !has;
    $('noExtensionShortcuts').hidden = has;
    if (!has) return;
    const canEdit = typeof api.commands.update === 'function'; // Firefox can change them here; Chrome can't
    const cmds = await api.commands.getAll();
    const wrap = $('browserShortcuts');
    wrap.textContent = '';
    for (const c of cmds) {
      if (!c.description || c.name.startsWith('_')) continue;
      const rec = keyRecorder({
        value: fromBrowserShortcut(c.shortcut),
        label: `Browser shortcut for ${c.description}`,
        readOnly: !canEdit,
        validate: browserShortcutProblem,
        onChange: async (combo) => {
          try {
            await api.commands.update({ name: c.name, shortcut: combo ? toFirefoxShortcut(combo) : '' });
            return true;
          } catch (err) {
            toast(`Couldn't use that shortcut: ${(err && err.message) || err}`);
            return false;
          }
        },
      });
      const controls = el('div', { class: 'controls' }, rec);
      if (canEdit && api.commands.reset) {
        controls.append(el('button', {
          type: 'button', class: 'btn ghost sm', title: 'Back to the original shortcut',
          onclick: async () => { await api.commands.reset(c.name); renderBrowserShortcuts(); },
        }, 'Reset'));
      }
      wrap.append(el('div', { class: 'set-row', 'data-command': c.name }, el('div', { class: 'set-label' }, c.description), controls));
    }
    const edge = /Edg\//.test(navigator.userAgent);
    $('openBrowserShortcutsBtn').hidden = canEdit;
    $('browserShortcutsNote').hidden = canEdit;
    $('browserShortcutsNote').textContent = canEdit ? '' : `Your browser only lets you change these on its own shortcuts page (${edge ? 'edge' : 'chrome'}://extensions/shortcuts).`;
  }

  function showSettingsTab(tab) {
    for (const b of document.querySelectorAll('#settingsTabs button')) {
      b.classList.toggle('active', b.dataset.tab === tab);
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    }
    for (const p of document.querySelectorAll('[data-panel]')) p.classList.toggle('active', p.dataset.panel === tab);
  }

  function openSettings(tab = 'shortcuts') {
    renderTabShortcuts();
    renderVoiceShortcuts();
    renderSoundShortcuts();
    renderBrowserShortcuts().catch(() => {});
    const meta = document.querySelector('meta[name="ebvc-version"]');
    $('appVersion').textContent = meta ? `Version ${meta.content}` : '';
    showSettingsTab(tab);
    if (!$('settingsDlg').open) $('settingsDlg').showModal();
  }

  /* ---------- backup ---------- */

  async function downloadBackup() {
    const all = await E.store.get(null);
    const list = Array.isArray(all.sounds) ? all.sounds : [];
    const data = {
      format: 'ebvc-backup',
      version: 1,
      created: new Date().toISOString(),
      settings: all.settings || {},
      customVoices: Array.isArray(all.customVoices) ? all.customVoices : [],
      sounds: list.map((x) => ({ ...x, ...(all[`sound:${x.id}`] || {}) })),
      backgrounds: (Array.isArray(all.customBackgrounds) ? all.customBackgrounds : []).map((x) => ({ ...x, ...(all[`bgsound:${x.id}`] || {}) })),
    };
    const stamp = new Date().toISOString().slice(0, 10);
    download(`voice-changer-backup-${stamp}.json`, JSON.stringify(data));
    toast('Backup downloaded.');
  }

  async function restoreBackup(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch (_) {
      return toast("That file isn't a voice changer backup.");
    }
    if (!data || data.format !== 'ebvc-backup' || !Array.isArray(data.sounds)) return toast("That file isn't a voice changer backup.");
    const n = data.sounds.length;
    const v = Array.isArray(data.customVoices) ? data.customVoices.length : 0;
    if (!confirm(`Restore this backup (${v} custom voice${v === 1 ? '' : 's'}, ${n} sound${n === 1 ? '' : 's'})? It replaces your current voices, sounds and settings.`)) return;
    const sets = {};
    const index = [];
    for (const x of data.sounds) {
      if (!x || typeof x.data !== 'string' || !x.data) continue;
      const id = typeof x.id === 'string' && /^[\w-]{1,64}$/.test(x.id) ? x.id : E.uid('s');
      sets[`sound:${id}`] = { mime: String(x.mime || 'audio/wav').slice(0, 64), data: x.data };
      index.push({ id, name: String(x.name || 'Sound').slice(0, 40), volume: Number.isFinite(Number(x.volume)) ? Math.min(2, Math.max(0, Number(x.volume))) : 1, key: typeof x.key === 'string' ? x.key.slice(0, 32) : '' });
    }
    const bgIndex = [];
    for (const x of Array.isArray(data.backgrounds) ? data.backgrounds : []) {
      if (!x || typeof x.data !== 'string' || !x.data) continue;
      const id = typeof x.id === 'string' && /^custombg_[\w-]{1,64}$/.test(x.id) ? x.id : E.uid('custombg');
      sets[`bgsound:${id}`] = { mime: String(x.mime || 'audio/wav').slice(0, 64), data: x.data };
      bgIndex.push({ id, name: String(x.name || 'My background').slice(0, 32) });
    }
    const old = await E.store.get(null);
    await E.store.remove(Object.keys(old).filter((k) => (k.startsWith('sound:') || k.startsWith('bgsound:')) && !sets[k]));
    await E.store.set({
      ...sets,
      sounds: index,
      customBackgrounds: bgIndex,
      customVoices: (Array.isArray(data.customVoices) ? data.customVoices : []).map((x) => E.normalizeVoice(x)),
      settings: { ...E.DEFAULT_SETTINGS, ...(data.settings && typeof data.settings === 'object' ? data.settings : {}) },
    });
    openSettings('backup');
    toast(`Restored ${v} voice${v === 1 ? '' : 's'} and ${index.length} sound${index.length === 1 ? '' : 's'}.`);
  }

  async function resetSettings() {
    if (!confirm('Reset all settings and shortcuts? Your voices and sounds stay.')) return;
    const keep = { voiceId: settings.voiceId, micDeviceLabel: settings.micDeviceLabel, outputDeviceLabel: settings.outputDeviceLabel };
    await E.store.set({ settings: { ...E.DEFAULT_SETTINGS, ...keep } });
    openSettings('backup');
    toast('Settings reset.');
  }

  async function deleteEverything() {
    if (!confirm('Delete ALL your custom voices, sounds and settings from this browser? This can\'t be undone. (Tip: download a backup first.)')) return;
    const all = await E.store.get(null);
    await E.store.remove(Object.keys(all));
    await E.store.set({ settings: { ...E.DEFAULT_SETTINGS } });
    openSettings('backup');
    toast('Everything was deleted.');
  }

  function bindSettings() {
    $('settingsBtn').addEventListener('click', () => openSettings());
    $('settingsLink').addEventListener('click', (e) => { e.preventDefault(); openSettings('audio'); });
    for (const b of document.querySelectorAll('#settingsTabs button')) b.addEventListener('click', () => showSettingsTab(b.dataset.tab));
    $('settingsDlg').addEventListener('cancel', (e) => { if (recordingKeys) e.preventDefault(); }); // Esc cancels the key box, not the window
    $('soundDlg').addEventListener('cancel', (e) => { if (recordingKeys) e.preventDefault(); });
    $('openBrowserShortcutsBtn').addEventListener('click', () => {
      const url = /Edg\//.test(navigator.userAgent) ? 'edge://extensions/shortcuts' : 'chrome://extensions/shortcuts';
      E.ext.tabs.create({ url });
    });
    $('backupBtn').addEventListener('click', downloadBackup);
    $('restoreBtn').addEventListener('click', () => $('restoreFile').click());
    $('restoreFile').addEventListener('change', (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) restoreBackup(f);
    });
    $('resetSettingsBtn').addEventListener('click', resetSettings);
    $('deleteAllBtn').addEventListener('click', deleteEverything);
  }

  /* ================= mute, test, background, recording ================= */

  /** Record any audio stream with MediaRecorder: { done: Promise<Blob>, stop() }. */
  function recordStream(stream, seconds) {
    const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] }));
    });
    rec.start(250);
    const timer = setTimeout(() => rec.state !== 'inactive' && rec.stop(), seconds * 1000);
    return { done, stop: () => { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); } };
  }

  let testing = false;
  async function testVoice() {
    if (testing) return;
    if (!live.running) await start();
    if (!live.running) return;
    testing = true;
    const btn = $('testVoiceBtn');
    btn.disabled = true;
    try {
      const r = live.engine.recordVoice(4);
      for (let n = 4; n > 0; n--) {
        btn.textContent = `Talk now… ${n}`;
        await new Promise((res) => setTimeout(res, 1000));
      }
      const blob = await r.done;
      btn.textContent = 'Playing back…';
      const audio = new Audio(URL.createObjectURL(blob)); // plays to your speakers/headphones only
      await audio.play().catch(() => {});
      await new Promise((res) => { audio.onended = res; audio.onerror = res; setTimeout(res, 6000); });
      URL.revokeObjectURL(audio.src);
    } finally {
      testing = false;
      btn.disabled = false;
      btn.textContent = 'Test my voice';
    }
  }

  const fileName = (name) => String(name).replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 60) || 'sound';
  const EXT_OF = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/flac': 'flac', 'audio/aac': 'aac' };
  /** Save a soundboard sound as a file. */
  async function downloadSound(id) {
    const s = sounds.find((x) => x.id === id);
    const r = await E.store.get(`sound:${id}`);
    const rec = r[`sound:${id}`];
    if (!s || !rec) return toast('That sound is missing.');
    const mime = String(rec.mime || 'audio/wav').split(';')[0];
    const bytes = E.base64ToBuffer(rec.data);
    if (mime === 'audio/mpeg' || mime === 'audio/wav' || mime === 'audio/x-wav') {
      download(`${fileName(s.name)}.${EXT_OF[mime]}`, new Blob([bytes], { type: mime })); // already a file any player opens
    } else {
      const buffer = await decodeFile(bytes); // e.g. a WebM recording: save as WAV so every player can open it
      download(`${fileName(s.name)}.wav`, encodeWav(buffer, 0, buffer.duration), 'audio/wav');
    }
    toast('Downloaded.');
  }

  let recording = null; // { stop, done, timer, started, cleanup }
  function fmtShort(sec) {
    return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  }
  function renderRecording() {
    const on = !!recording;
    $('recordToggle').classList.toggle('recording', on);
    $('recordLabel').textContent = on ? 'Stop' : 'Start recording';
    $('recordSource').disabled = on;
    if (!on) $('recordTime').textContent = `0:00 / ${fmtShort(MAX_CLIP_SECONDS)}`;
  }
  async function startRecordingSound() {
    const source = $('recordSource').value;
    try {
      if (source === 'fx') {
        if (!live.running) await start();
        if (!live.running) return;
        const r = live.engine.recordVoice(MAX_CLIP_SECONDS);
        recording = { ...r, cleanup: () => {} };
      } else {
        const stream = await md.getUserMedia({ audio: { echoCancellation: settings.echoCancellation, noiseSuppression: settings.noiseSuppression, autoGainControl: settings.autoGainControl } });
        const r = recordStream(stream, MAX_CLIP_SECONDS);
        recording = { ...r, cleanup: () => stream.getTracks().forEach((t) => t.stop()) };
      }
    } catch (err) {
      recording = null;
      renderRecording();
      return toast(errText(err));
    }
    recording.started = performance.now();
    recording.timer = setInterval(() => {
      const sec = (performance.now() - recording.started) / 1000;
      $('recordTime').textContent = `${fmtShort(sec)} / ${fmtShort(MAX_CLIP_SECONDS)}`;
      if (sec >= MAX_CLIP_SECONDS) finishRecordingSound();
    }, 200);
    recording.done.then(() => { if (recording) finishRecordingSound(); });
    renderRecording();
  }
  async function finishRecordingSound(discard = false) {
    const r = recording;
    if (!r) return;
    recording = null;
    clearInterval(r.timer);
    r.stop();
    const blob = await r.done;
    r.cleanup();
    renderRecording();
    if (discard) return;
    if ($('recordDlg').open) $('recordDlg').close();
    if (blob.size < 1000) return toast('Nothing was recorded.');
    const ext = blob.type.includes('ogg') ? 'ogg' : 'webm';
    addSoundFiles([new File([blob], `recording.${ext}`, { type: blob.type || 'audio/webm' })], { title: 'Add recorded sound', name: 'My recording' });
  }

  /* ---------- free sound library ---------- */

  const sfxAdded = (id) => sounds.some((x) => x.sfx === id);
  function renderSfx() {
    const wrap = $('sfxList');
    wrap.textContent = '';
    for (const sfx of E.SFX) {
      const item = el('div', { class: 'sfx-item', 'data-sfx': sfx.id }, el('span', { class: 'sfx-name' }, sfx.name),
        el('button', { class: 'btn ghost sm', type: 'button', title: `Preview ${sfx.name}`, onclick: () => previewSfx(sfx.id) }, 'Play'));
      if (sfxAdded(sfx.id)) item.append(el('span', { class: 'added' }, 'Added'));
      else item.append(el('button', { class: 'btn sm', type: 'button', onclick: () => addSfx([sfx.id]) }, 'Add'));
      wrap.append(item);
    }
    $('sfxAddAll').disabled = E.SFX.every((x) => sfxAdded(x.id));
  }
  async function previewSfx(id) {
    const buf = await E.renderSfx(id);
    if (!preview) preview = { ctx: E.createContext(), sources: new Set() };
    await preview.ctx.resume();
    const src = preview.ctx.createBufferSource();
    src.buffer = buf;
    const g = preview.ctx.createGain();
    g.gain.value = settings.soundVolume;
    src.connect(g).connect(preview.ctx.destination);
    src.onended = () => preview && preview.sources.delete(src);
    preview.sources.add(src);
    src.start();
  }
  async function addSfx(ids) {
    const todo = ids.filter((id) => !sfxAdded(id));
    if (!todo.length) return;
    const sets = {};
    const entries = [];
    for (const id of todo) {
      const buf = await E.renderSfx(id);
      const sid = E.uid('s');
      sets[`sound:${sid}`] = { mime: 'audio/wav', data: E.bufferToBase64(encodeWav(buf, 0, buf.duration)) };
      entries.push({ id: sid, name: E.SFX.find((x) => x.id === id).name, volume: 1, key: '', cat: 'Starter', sfx: id });
    }
    await E.store.set(sets);
    const r = await E.store.get('sounds');
    await E.store.set({ sounds: [...(Array.isArray(r.sounds) ? r.sounds : []), ...entries] });
    toast(`Added ${entries.length} sound${entries.length > 1 ? 's' : ''}.`);
  }

  function bindLiveExtras() {
    $('sfxBtn').addEventListener('click', () => { renderSfx(); $('sfxDlg').showModal(); });
    $('sfxAddAll').addEventListener('click', () => addSfx(E.SFX.map((x) => x.id)));
    $('muteBtn').addEventListener('click', () => E.updateSettings({ micMuted: !settings.micMuted }));
    $('testVoiceBtn').addEventListener('click', () => testVoice().catch((err) => toast(errText(err))));
    $('tuneDemoBtn').addEventListener('click', playTuneDemo);
    $('voiceGateThreshold').addEventListener('input', (e) => {
      settings.voiceGateThreshold = Number(e.target.value); // live while dragging, saved on release
      applyToEngine();
      renderGate();
    });
    $('voiceGateThreshold').addEventListener('change', (e) => E.updateSettings({ voiceGateThreshold: Number(e.target.value) }));
    $('discordTipOk').addEventListener('click', () => { $('discordTip').hidden = true; E.updateSettings({ discordTipSeen: true }); });
    $('pbPick').addEventListener('click', () => $('pbFile').click());
    $('pbFile').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; setPageBackground(f); });
    $('pbRemove').addEventListener('click', removePageBackground);
    for (const key of ['pageBackgroundDim', 'pageBackgroundBlur']) {
      const input = $(key);
      input.addEventListener('input', () => { settings[key] = Number(input.value); applyPageBackground(); });
      input.addEventListener('change', () => E.updateSettings({ [key]: Number(input.value) }));
    }
    $('bgFile').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; addBackgroundFile(f); });
    $('compactBtn').addEventListener('click', () => E.updateSettings({ compactView: !settings.compactView }));
    for (const b of document.querySelectorAll('#themeSeg button')) b.addEventListener('click', () => E.updateSettings({ theme: b.dataset.theme }));
    $('randomVoiceBtn').addEventListener('click', randomVoice);
    $('libraryBtn').addEventListener('click', openLibrary);
    $('librarySearch').addEventListener('input', renderLibrary);
    $('libraryDlg').addEventListener('close', () => { $('libraryGrid').textContent = ''; });
    $('soundSearch').addEventListener('input', renderPads);
    $('recordBtn').addEventListener('click', () => { renderRecording(); $('recordDlg').showModal(); });
    $('recordToggle').addEventListener('click', () => (recording ? finishRecordingSound() : startRecordingSound()));
    $('recordDlg').addEventListener('close', () => { if (recording) finishRecordingSound(true); });
  }

  /* ================= wiring ================= */

  function onStoreChange(changes) {
    if (changes.settings) {
      const prev = settings;
      settings = { ...E.DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
      renderSettings();
      applyToEngine();
      if (E.player && prev.musicToCall !== settings.musicToCall) E.player.render();
      if (prev.voiceId !== settings.voiceId || JSON.stringify(prev.pinnedVoices) !== JSON.stringify(settings.pinnedVoices)) renderVoices();
      else renderHero();
      if (live.running && ['micDeviceLabel', 'noiseSuppression', 'echoCancellation', 'autoGainControl'].some((k) => prev[k] !== settings[k])) {
        openMic().catch((err) => toast(errText(err)));
      }
      if (prev.outputDeviceLabel !== settings.outputDeviceLabel) routeOutput();
      if (prev.smoothPitch !== settings.smoothPitch && live.running) { stop(); start(); } // switch pitch shifter
      if (prev.musicSource !== settings.musicSource || prev.musicDeviceLabel !== settings.musicDeviceLabel) syncMusic();
      renderDevices();
    }
    if (changes.customBackgrounds) {
      customBackgrounds = changes.customBackgrounds.newValue || [];
      renderBackgrounds();
    }
    if (changes.customVoices) {
      customVoices = changes.customVoices.newValue || [];
      renderVoices();
      applyToEngine();
    }
    if (changes.sounds) {
      sounds = changes.sounds.newValue || [];
      renderPads();
      if ($('settingsDlg').open && !recordingKeys) renderSoundShortcuts();
      if ($('sfxDlg').open) renderSfx();
    }
    if (changes.settings && $('settingsDlg').open && !recordingKeys) {
      renderTabShortcuts();
      renderVoiceShortcuts();
    }
    if (changes.cmd && changes.cmd.newValue) handleCommand(changes.cmd.newValue);
    if (changes.ytClip && changes.ytClip.newValue) takeYouTubeClip(changes.ytClip.newValue);
  }

  function bind() {
    $('startBtn').addEventListener('click', () => (live.running ? stop() : start()));
    $('setupBtn').addEventListener('click', openSetup);

    for (const key of TOGGLES) {
      $(key).addEventListener('change', (e) => E.updateSettings({ [key]: e.target.checked }));
    }
    for (const key of SLIDERS) {
      const input = $(key);
      input.addEventListener('input', () => {
        settings[key] = Number(input.value); // live while dragging, saved on release
        showValue(input);
        applyToEngine();
      });
      input.addEventListener('change', () => E.updateSettings({ [key]: Number(input.value) }));
    }

    $('micDevice').addEventListener('change', (e) => E.updateSettings({ micDeviceLabel: e.target.value }));
    $('outputDevice').addEventListener('change', (e) => E.updateSettings({ outputDeviceLabel: e.target.value }));
    $('chooseOutputBtn').addEventListener('click', chooseOutput);
    $('musicSource').addEventListener('change', (e) => {
      const v = e.target.value;
      if (v === 'tab') return pickTab();
      if (v.startsWith('device:')) return E.updateSettings({ musicSource: 'device', musicDeviceLabel: v.slice(7) });
      return E.updateSettings({ musicSource: 'none' });
    });

    // voices
    $('newVoiceBtn').addEventListener('click', () => openEditor({ ...E.VOICE_DEFAULTS, name: 'My voice' }, true));
    $('importVoiceBtn').addEventListener('click', () => $('importDlg').showModal());
    $('editorForm').addEventListener('submit', (e) => {
      e.preventDefault();
      $('editorDlg').close();
      saveVoice();
    });
    $('editorDlg').addEventListener('close', () => {
      editing = null;
      applyToEngine();
      renderHero();
    });
    $('deleteVoiceBtn').addEventListener('click', () => editing && removeVoice(editing.id));
    $('resetVoiceBtn').addEventListener('click', () => {
      editing.draft = { ...E.VOICE_DEFAULTS };
      buildEditorBody();
      applyToEngine();
    });
    $('shareVoiceBtn').addEventListener('click', async () => {
      const code = shareCode({ ...editing.draft, name: $('voiceName').value || 'Custom voice' });
      toast((await copyText(code)) ? 'Share code copied. Send it to a friend!' : code);
    });
    $('importBtn').addEventListener('click', () => importVoices($('importText').value));
    $('importFileBtn').addEventListener('click', () => $('importFile').click());
    $('importFile').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) importVoices(await f.text());
    });
    $('exportAllBtn').addEventListener('click', () => {
      if (!customVoices.length) return toast("You haven't made any custom voices yet.");
      download('my-voices.ebvc.json', JSON.stringify({ format: 'ebvc-voices', version: 1, voices: customVoices.map(voicePayload) }, null, 2));
    });

    // soundboard
    $('addSoundBtn').addEventListener('click', () => $('soundFile').click());
    $('ytBtn').addEventListener('click', () => openYouTubeDialog());
    $('ytForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('ytUrl').value;
      if (!parseYouTube(text)) return toast("That doesn't look like a YouTube link.");
      $('ytDlg').close();
      openYouTube(text);
    });
    // Paste a YouTube link anywhere on the page.
    document.addEventListener('paste', (e) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')) return;
      const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
      if (!parseYouTube(text)) return;
      e.preventDefault();
      toast('Opening YouTube…');
      openYouTube(text);
    });
    $('soundFile').addEventListener('change', (e) => {
      addSoundFiles(e.target.files);
      e.target.value = '';
    });
    $('stopAllBtn').addEventListener('click', stopAll);
    $('soundForm').addEventListener('submit', (e) => {
      e.preventDefault();
      $('soundDlg').close();
      saveSound();
    });
    $('soundVol').addEventListener('input', (e) => showValue(e.target));
    $('deleteSoundBtn').addEventListener('click', () => removeSound(editingSoundId));
    $('downloadSoundBtn').addEventListener('click', () => downloadSound(editingSoundId).catch((err) => toast(errText(err))));
    $('trimDownloadBtn').addEventListener('click', () => {
      if (!trim) return;
      download(`${fileName($('trimName').value || 'recording')}.wav`, encodeWav(trim.buffer, trim.start, trim.end), 'audio/wav');
      toast('Downloaded.');
    });
    $('previewSoundBtn').addEventListener('click', () => previewSound(editingSoundId));
    $('trimSoundBtn').addEventListener('click', () => trimExistingSound(editingSoundId));
    bindTrimmer();

    // dialogs: [data-close] buttons
    for (const b of document.querySelectorAll('[data-close]')) {
      b.addEventListener('click', () => b.closest('dialog').close());
    }
    for (const b of document.querySelectorAll('#osTabs button')) b.addEventListener('click', () => showGuide(b.dataset.os));
    for (const block of document.querySelectorAll('.code')) {
      block.append(el('button', {
        class: 'icon-btn copy', type: 'button', icon: ICON.copy, title: 'Copy', 'aria-label': 'Copy',
        onclick: async () => toast((await copyText(block.querySelector('pre').textContent)) ? 'Copied.' : 'Copy failed.'),
      }));
    }

    // keyboard shortcuts (while this tab is focused) — see Settings → Shortcuts
    document.addEventListener('keydown', (e) => {
      if (recordingKeys || e.defaultPrevented || e.repeat) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.target.closest && e.target.closest('input[type="text"], input[type="number"], textarea, select, [contenteditable="true"]')) return;
      const combo = comboFromEvent(e);
      if (!combo) return;
      const sc = shortcuts();
      if (sc.holdEffect && combo === sc.holdEffect) {
        e.preventDefault();
        if (!holdActive) { holdActive = true; applyToEngine(); }
        return;
      }
      const action = ACTIONS.find((a) => a.id !== 'holdEffect' && sc[a.id] === combo);
      if (action) {
        e.preventDefault();
        action.run();
        return;
      }
      const vk = settings.voiceKeys || {};
      const vid = Object.keys(vk).find((id) => vk[id] === combo);
      if (vid) {
        e.preventDefault();
        const v = E.findVoice(vid, customVoices);
        E.updateSettings({ voiceId: v.id, enabled: true });
        toast(`Voice: ${v.name}`);
        return;
      }
      const s = sounds.find((x) => normCombo(x.key) === combo);
      if (s) {
        e.preventDefault();
        playSound(s.id);
      }
    });
    bindSettings();
    // Releasing the "hold for voice effect" key (or leaving the tab) turns the effect back off.
    const releaseHold = () => { if (holdActive) { holdActive = false; applyToEngine(); } };
    document.addEventListener('keyup', (e) => {
      const hold = shortcuts().holdEffect;
      if (!hold || !holdActive) return;
      const mainKey = hold.split('+').pop();
      const k = comboFromEvent({ ...e, key: e.key, code: e.code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false });
      const released = k === mainKey || (e.key === 'Shift' && hold.includes('Shift')) || (e.key === 'Control' && hold.includes('Ctrl')) || (e.key === 'Alt' && hold.includes('Alt'));
      if (released) releaseHold();
    });
    window.addEventListener('blur', releaseHold);
    bindLiveExtras();

    // drag & drop audio files anywhere
    let depth = 0;
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    window.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      document.body.classList.add('dragging');
    });
    window.addEventListener('dragover', (e) => { if (hasFiles(e) || (e.dataTransfer && [...e.dataTransfer.types].includes('text/uri-list'))) e.preventDefault(); });
    window.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (!depth) document.body.classList.remove('dragging');
    });
    window.addEventListener('drop', (e) => {
      const link = e.dataTransfer && (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'));
      if (!hasFiles(e) && link && parseYouTube(link.split('\n')[0])) {
        e.preventDefault();
        openYouTube(link.split('\n')[0]);
        return;
      }
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      document.body.classList.remove('dragging');
      if (E.player && e.target.closest && e.target.closest('#sec-player')) E.player.addFiles(e.dataTransfer.files); // songs
      else addSoundFiles(e.dataTransfer.files);
    });

    window.addEventListener('beforeunload', (e) => {
      if (live.running) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    if (md && md.addEventListener) md.addEventListener('devicechange', refreshDevices);

    // Popup → "open Studio" focuses this tab instead of opening another; also reports status.
    const api = E.ext;
    if (api && api.runtime && api.runtime.onMessage) {
      api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg && msg.type === 'focus-studio') {
          api.tabs.getCurrent().then((tab) => {
            if (!tab) return;
            api.tabs.update(tab.id, { active: true });
            if (api.windows) api.windows.update(tab.windowId, { focused: true });
          });
          sendResponse({ ok: true, running: live.running });
        } else if (msg && msg.type === 'studio-status') {
          sendResponse({ ok: true, running: live.running });
        }
      });
    }
  }

  {
    const meta = document.querySelector('meta[name="ebvc-version"]');
    E.PITCH_WORKLET_URL = `../shared/pitch-worklet.js?v=${meta ? meta.content : '1'}`;
  }

  async function init() {
    const st = await E.loadState();
    settings = st.settings;
    customVoices = st.customVoices;
    sounds = st.sounds;
    customBackgrounds = st.customBackgrounds;
    if (E.store.isExtension) $('websiteModeBox').hidden = false;
    bind();
    renderVoices();
    renderPads();
    renderSettings();
    renderLive();
    staggerIn($('voices'));
    staggerIn($('pads'));
    staggerIn($('bgGrid'));
    await refreshDevices();
    E.store.onChanged(onStoreChange);
    if (location.hash === '#setup') openSetup();
    if (E.store.isExtension) E.store.get('ytClip').then((r) => takeYouTubeClip(r.ytClip));
  }

  // Exposed for automated tests only.
  E.studio = { live, toast, settings: () => settings, start, stop, openSoundEditor, addSoundFiles, playSound, importVoices, shareCode, decodeFile, parseYouTube, openSettings, openLibrary };

  init();
})();
