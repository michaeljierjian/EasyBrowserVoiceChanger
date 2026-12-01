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
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
  };

  let settings = { ...E.DEFAULT_SETTINGS };
  let customVoices = [];
  let sounds = [];
  let devices = [];
  const pickedOutputs = new Map(); // label → deviceId (Firefox's selectAudioOutput)

  const live = { running: false, starting: false, ctx: null, engine: null, mic: null, music: null, musicKey: '', out: null, raf: 0 };
  let editing = null; // { draft, id } while the voice editor is open
  let editingSoundId = null;
  let preview = null; // { ctx, sources: Set }
  let musicToken = 0;

  /* ================= helpers ================= */

  const svgIcon = (markup) => document.importNode(new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement, true);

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

  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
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

  function renderVoices() {
    const wrap = $('voices');
    wrap.textContent = '';
    for (const v of E.allVoices(customVoices)) {
      const item = el('div', { class: `voice${v.id === settings.voiceId ? ' active' : ''}` });
      const desc = v.builtin ? E.describeVoice(v) : `custom · ${E.describeVoice(v)}`;
      item.append(
        el('button', { class: 'pick', type: 'button', title: `${v.name} · ${desc}`, onclick: () => E.updateSettings({ voiceId: v.id, enabled: true }) },
          el('span', { class: 'name' }, v.name), el('span', { class: 'desc' }, desc)),
        el('button', {
          class: 'icon-btn edit', type: 'button', icon: ICON.edit,
          title: v.builtin ? 'Customize (saves a copy)' : 'Edit', 'aria-label': `Edit ${v.name}`,
          onclick: () => openEditor(v, false),
        }),
      );
      wrap.append(item);
    }
  }

  function renderPads() {
    const wrap = $('pads');
    wrap.textContent = '';
    sounds.forEach((s) => {
      const pad = el('div', { class: 'pad', 'data-id': s.id });
      const hit = el('button', { class: 'hit', type: 'button', title: `Play ${s.name}`, onclick: () => playSound(s.id) }, s.name);
      pad.append(hit);
      if (s.key) pad.append(el('span', { class: 'key' }, s.key));
      pad.append(el('button', {
        class: 'icon-btn more', type: 'button', icon: ICON.more, title: 'Edit sound', 'aria-label': `Edit ${s.name}`,
        onclick: () => openSoundEditor(s.id),
      }));
      wrap.append(pad);
    });
    wrap.append(el('button', { class: 'pad add', type: 'button', onclick: () => $('soundFile').click() }, '+ Add sounds'));
  }

  function renderSettings() {
    for (const key of ['enabled', 'hearSelf', 'hearSounds', 'noiseSuppression', 'echoCancellation', 'autoGainControl', 'websiteMode']) {
      $(key).checked = !!settings[key];
    }
    for (const key of ['voiceVolume', 'musicVolume', 'soundVolume', 'monitorVolume']) {
      const input = $(key);
      if (document.activeElement !== input) input.value = settings[key];
      showValue(input);
    }
  }

  const showValue = (input) => {
    setFill(input);
    input.nextElementSibling.textContent = `${Math.round(input.value * 100)}%`;
  };

  function renderLive() {
    const btn = $('startBtn');
    btn.textContent = live.starting ? 'Starting…' : live.running ? 'Stop' : 'Start';
    btn.disabled = live.starting;
    btn.classList.toggle('primary', !live.running);
    btn.classList.toggle('live', live.running);
    $('statusDot').classList.toggle('on', live.running);
    $('statusText').textContent = live.running ? 'Live' : 'Not live';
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

  function applyToEngine() {
    if (live.engine) live.engine.apply(settings, editing ? editing.draft : currentVoice());
  }

  async function start() {
    if (live.running || live.starting) return;
    if (!md || !md.getUserMedia) return toast('This browser has no microphone support.');
    live.starting = true;
    renderLive();
    try {
      const ctx = E.createContext();
      await ctx.resume();
      const engine = new E.Engine(ctx);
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
    cancelAnimationFrame(live.raf);
    clearMusic();
    if (live.mic) live.mic.getTracks().forEach((t) => t.stop());
    if (live.out) {
      live.out.pause();
      live.out.srcObject = null;
    }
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

  function tick() {
    if (!live.running) return;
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
    if (buf && live.running && live.ctx === ctx) live.engine.playSound(cmd.id, buf, meta.volume ?? 1);
  }

  const cleanName = (file) => file.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'Sound';
  const isAudioFile = (f) => (f.type && f.type.startsWith('audio/')) || /\.(mp3|wav|ogg|oga|m4a|aac|flac|webm|opus)$/i.test(f.name);

  async function addSoundFiles(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    const list = [...sounds];
    let added = 0;
    for (const f of files) {
      if (!isAudioFile(f)) {
        toast(`“${f.name}” isn't an audio file.`);
        continue;
      }
      if (f.size > MAX_SOUND_MB * 1024 * 1024) {
        toast(`“${f.name}” is too big (max ${MAX_SOUND_MB} MB). Try a shorter clip.`);
        continue;
      }
      const buf = await f.arrayBuffer();
      try {
        await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf.slice(0));
      } catch (_) {
        toast(`Couldn't read “${f.name}”.`);
        continue;
      }
      const id = E.uid('s');
      await E.store.set({ [`sound:${id}`]: { mime: f.type || 'audio/mpeg', data: E.bufferToBase64(buf) } });
      list.push({ id, name: cleanName(f.name), volume: 1, key: '' });
      added++;
    }
    if (added) {
      await E.store.set({ sounds: list });
      toast(`Added ${added} sound${added > 1 ? 's' : ''}.`);
    }
  }

  function openSoundEditor(id) {
    const s = sounds.find((x) => x.id === id);
    if (!s) return;
    editingSoundId = id;
    $('soundName').value = s.name;
    $('soundVol').value = s.volume ?? 1;
    showValue($('soundVol'));
    $('soundKey').value = s.key || '';
    const index = sounds.indexOf(s);
    $('soundSlot').textContent = index < 8
      ? `This is sound ${index + 1}. You can give it a browser-wide shortcut in your browser's extension shortcut settings (“Play soundboard sound ${index + 1}”).`
      : '';
    $('soundDlg').showModal();
  }

  async function saveSound() {
    const id = editingSoundId;
    const key = $('soundKey').value.toLowerCase();
    const list = sounds.map((s) => {
      if (s.id === id) {
        return { ...s, name: $('soundName').value.trim().slice(0, 40) || s.name, volume: Number($('soundVol').value), key };
      }
      return key && s.key === key ? { ...s, key: '' } : s; // a key belongs to one sound
    });
    await E.store.set({ sounds: list });
  }

  async function deleteSound() {
    const id = editingSoundId;
    const s = sounds.find((x) => x.id === id);
    if (!s || !confirm(`Delete “${s.name}”?`)) return;
    $('soundDlg').close();
    await E.store.set({ sounds: sounds.filter((x) => x.id !== id) });
    await E.store.remove(`sound:${id}`);
    if (live.ctx) E.forgetSound(live.ctx, id);
    if (preview) E.forgetSound(preview.ctx, id);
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
    await E.updateSettings({ voiceId: voice.id, enabled: true });
    toast(`Saved “${voice.name}”.`);
  }

  async function deleteVoice() {
    const id = editing && editing.id;
    const v = customVoices.find((x) => x.id === id);
    if (!v || !confirm(`Delete “${v.name}”?`)) return;
    editing = null;
    $('editorDlg').close();
    await E.store.set({ customVoices: customVoices.filter((x) => x.id !== id) });
    if (settings.voiceId === id) await E.updateSettings({ voiceId: 'natural' });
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
    await E.updateSettings({ voiceId: voices[voices.length - 1].id, enabled: true });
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

  /* ================= wiring ================= */

  function onStoreChange(changes) {
    if (changes.settings) {
      const prev = settings;
      settings = { ...E.DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
      renderSettings();
      applyToEngine();
      if (prev.voiceId !== settings.voiceId) renderVoices();
      if (live.running && ['micDeviceLabel', 'noiseSuppression', 'echoCancellation', 'autoGainControl'].some((k) => prev[k] !== settings[k])) {
        openMic().catch((err) => toast(errText(err)));
      }
      if (prev.outputDeviceLabel !== settings.outputDeviceLabel) routeOutput();
      if (prev.musicSource !== settings.musicSource || prev.musicDeviceLabel !== settings.musicDeviceLabel) syncMusic();
      renderDevices();
    }
    if (changes.customVoices) {
      customVoices = changes.customVoices.newValue || [];
      renderVoices();
      applyToEngine();
    }
    if (changes.sounds) {
      sounds = changes.sounds.newValue || [];
      renderPads();
    }
    if (changes.cmd && changes.cmd.newValue) handleCommand(changes.cmd.newValue);
  }

  function bind() {
    $('startBtn').addEventListener('click', () => (live.running ? stop() : start()));
    $('setupBtn').addEventListener('click', openSetup);

    for (const key of ['enabled', 'hearSelf', 'hearSounds', 'noiseSuppression', 'echoCancellation', 'autoGainControl', 'websiteMode']) {
      $(key).addEventListener('change', (e) => E.updateSettings({ [key]: e.target.checked }));
    }
    for (const key of ['voiceVolume', 'musicVolume', 'soundVolume', 'monitorVolume']) {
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
    });
    $('deleteVoiceBtn').addEventListener('click', deleteVoice);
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
    $('soundKey').addEventListener('keydown', (e) => {
      if (e.key === 'Tab' || e.key === 'Enter' || e.key === 'Escape') return;
      e.preventDefault();
      if (e.key === 'Backspace' || e.key === 'Delete') e.target.value = '';
      else if (e.key.length === 1 && e.key !== ' ') e.target.value = e.key.toLowerCase();
    });
    $('deleteSoundBtn').addEventListener('click', deleteSound);
    $('previewSoundBtn').addEventListener('click', () => previewSound(editingSoundId));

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

    // keyboard shortcuts for sounds (while this tab is focused)
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.target.closest && e.target.closest('input[type="text"], textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'Escape') return stopAll();
      const s = sounds.find((x) => x.key && x.key === e.key.toLowerCase());
      if (s) {
        e.preventDefault();
        playSound(s.id);
      }
    });

    // drag & drop audio files anywhere
    let depth = 0;
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    window.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      document.body.classList.add('dragging');
    });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (!depth) document.body.classList.remove('dragging');
    });
    window.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      document.body.classList.remove('dragging');
      addSoundFiles(e.dataTransfer.files);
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

  async function init() {
    const st = await E.loadState();
    settings = st.settings;
    customVoices = st.customVoices;
    sounds = st.sounds;
    if (E.store.isExtension) $('websiteCard').hidden = false;
    bind();
    renderVoices();
    renderPads();
    renderSettings();
    renderLive();
    await refreshDevices();
    E.store.onChanged(onStoreChange);
    if (location.hash === '#setup') openSetup();
  }

  // Exposed for automated tests only.
  E.studio = { live, start, stop, addSoundFiles, playSound, importVoices, shareCode };

  init();
})();
