/*
 * Easy Browser Voice Changer — music player.
 * Add songs (kept in this browser) and play them like a real player: play/pause, previous/next,
 * rewind and fast-forward (hold to keep going), seek anywhere on the waveform, speed, shuffle and
 * repeat. Keyboard media keys work too. You always hear the song yourself; while the voice changer
 * is on it also goes into the call (Mix → Music volume, "Send music to the call" and "Lower music
 * while I talk" all apply).
 */
(() => {
  'use strict';
  const E = globalThis.EBVC;
  if (!E || !E.media || !document.getElementById('sec-player')) return;

  const $ = (id) => document.getElementById(id);
  const toast = (msg) => (E.studio && E.studio.toast ? E.studio.toast(msg) : console.warn(msg));
  const MAX_MB = 300; // per song
  const ANALYSE_MB = 80; // bigger files skip the waveform (decoding would use a lot of memory)
  const PEAKS = 600;
  const SKIP = 10;
  const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba|webm|mp4|m4v|mov|mkv)$/i;

  const I = (p, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${p}</svg>`;
  const ICONS = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="2.4" height="14" rx="1"/><path d="M19 6.2v11.6a1 1 0 0 1-1.55.83L9.2 13.2a1.4 1.4 0 0 1 0-2.4l8.25-5.43A1 1 0 0 1 19 6.2z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="16.6" y="5" width="2.4" height="14" rx="1"/><path d="M5 6.2v11.6a1 1 0 0 0 1.55.83l8.25-5.43a1.4 1.4 0 0 0 0-2.4L6.55 5.37A1 1 0 0 0 5 6.2z"/></svg>',
    back: I('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.6" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" stroke="none" font-family="system-ui, sans-serif">10</text>'),
    fwd: I('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.6" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" stroke="none" font-family="system-ui, sans-serif">10</text>'),
    shuffle: I('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'),
    repeat: I('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'),
    repeatOne: I('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/><path d="M11 10.5l1.2-.8V14.5" stroke-width="1.8"/>'),
    note: I('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
    x: I('<path d="M6 6l12 12M18 6 6 18"/>'),
    grip: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  };
  const icon = (name) => document.importNode(new DOMParser().parseFromString(ICONS[name], 'text/html').body.firstElementChild, true);
  const setIcon = (btn, name) => { btn.textContent = ''; btn.append(icon(name)); };
  const fmt = (sec) => {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  };
  const cleanName = (name) => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Song';

  let songs = []; // { id, name, duration, peaks: number[] (0..1) | null }
  const prefs = { volume: 0.8, loop: 'all', shuffle: false, rate: 1, current: null };
  let index = -1;
  let url = '';
  let el = null;
  let graph = null; // { ctx, src, gain, engine } while the voice changer is on
  let shuffleBag = [];
  let raf = 0;

  /* ---------- the audio element (and routing into the voice changer) ---------- */
  function makeElement() {
    const a = new Audio();
    a.preload = 'auto';
    a.addEventListener('play', () => a === el && render());
    a.addEventListener('pause', () => a === el && render());
    a.addEventListener('ended', () => a === el && next(true));
    a.addEventListener('loadedmetadata', () => a === el && renderProgress());
    a.addEventListener('durationchange', () => a === el && renderProgress());
    a.addEventListener('error', () => { if (a === el && a.getAttribute('src')) toast("This song can't be played in this browser."); });
    a.playbackRate = a.defaultPlaybackRate = prefs.rate;
    return a;
  }
  el = makeElement();

  /** Move playback onto a fresh element (an element joined to a voice changer stays tied to it). */
  function swapElement() {
    const old = el;
    const t = old.currentTime || 0;
    const playing = !old.paused && !old.ended;
    old.pause();
    el = makeElement();
    el.volume = graph ? 1 : prefs.volume;
    if (url) {
      el.src = url;
      if (t > 0) el.addEventListener('loadedmetadata', () => { try { el.currentTime = t; } catch (_) { /* not seekable */ } }, { once: true });
      if (playing) el.play().catch(() => {});
    }
    old.removeAttribute('src');
    try { old.load(); } catch (_) { /* fine */ }
  }

  /** The voice changer started: you keep hearing the song, and it also goes into the call. */
  function attach(engine) {
    detach();
    const ctx = engine.ctx;
    swapElement();
    try {
      const src = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      gain.gain.value = prefs.volume;
      src.connect(gain);
      gain.connect(ctx.destination); // your headphones
      if (engine.songIn) gain.connect(engine.songIn); // the call
      graph = { ctx, src, gain, engine };
      el.volume = 1;
    } catch (err) {
      graph = null;
      el.volume = prefs.volume;
    }
    render();
  }

  /** The voice changer stopped: keep playing, just to you. */
  function detach() {
    if (!graph) return;
    try { graph.gain.disconnect(); graph.src.disconnect(); } catch (_) { /* already gone */ }
    graph = null;
    swapElement();
    el.volume = prefs.volume;
    render();
  }

  /* ---------- songs ---------- */
  const duration = () => {
    const d = el.duration;
    if (Number.isFinite(d) && d > 0) return d;
    return (songs[index] && songs[index].duration) || 0;
  };

  async function analyse(file) {
    if (file.size > ANALYSE_MB * 1024 * 1024) return { duration: 0, peaks: null };
    const data = await file.arrayBuffer();
    const audio = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(data);
    const chans = [];
    for (let c = 0; c < audio.numberOfChannels; c++) chans.push(audio.getChannelData(c));
    const per = Math.max(1, Math.floor(audio.length / PEAKS));
    const peaks = new Float32Array(Math.min(PEAKS, Math.ceil(audio.length / per)));
    let top = 0;
    for (let i = 0; i < peaks.length; i++) {
      let m = 0;
      for (const d of chans) for (let j = i * per, end = Math.min(audio.length, j + per); j < end; j++) { const v = Math.abs(d[j]); if (v > m) m = v; }
      peaks[i] = m;
      if (m > top) top = m;
    }
    return { duration: audio.duration, peaks: Array.from(peaks, (v) => Math.round((top ? Math.sqrt(v / top) : 0) * 100) / 100) };
  }

  let adding = false;
  async function addFiles(fileList) {
    const files = [...fileList].filter((f) => /^(audio|video)\//.test(f.type) || AUDIO_EXT.test(f.name));
    if (!files.length) return toast('Pick audio files (MP3, WAV, OGG, M4A, FLAC…).');
    if (adding) return toast('Still adding the last songs…');
    adding = true;
    const btn = $('addSongBtn');
    const first = songs.length;
    let added = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        btn.textContent = files.length > 1 ? `Adding ${i + 1}/${files.length}…` : 'Adding…';
        if (f.size > MAX_MB * 1024 * 1024) { toast(`“${f.name}” is too big (max ${MAX_MB} MB).`); continue; }
        let info;
        try { info = await analyse(f); } catch (_) { toast(`“${f.name}” can't be played in this browser.`); continue; }
        const id = E.uid('song');
        try {
          await E.media.putFile(id, f);
        } catch (err) {
          toast(`Couldn't save “${f.name}”: ${err && err.message ? err.message : 'not enough space'}`);
          continue;
        }
        songs.push({ id, name: cleanName(f.name), duration: info.duration, peaks: info.peaks });
        added++;
      }
      if (added) {
        await save();
        if (index < 0) await load(first, false);
        toast(added === 1 ? `Added “${songs[songs.length - 1].name}”.` : `Added ${added} songs.`);
      }
    } finally {
      adding = false;
      btn.textContent = 'Add songs';
      render();
    }
    return added;
  }

  async function load(i, play = true) {
    const s = songs[i];
    if (!s) return;
    const blob = await E.media.getFile(s.id);
    if (!blob) { toast('That song is missing. Remove it and add it again.'); return; }
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    index = i;
    prefs.current = s.id;
    savePrefs();
    el.src = url;
    el.playbackRate = el.defaultPlaybackRate = prefs.rate;
    if (play) await el.play().catch((err) => toast(`Couldn't play: ${err && err.message ? err.message : err}`));
    render();
  }

  async function remove(i) {
    const s = songs[i];
    if (!s) return;
    if (i === index) {
      el.pause();
      el.removeAttribute('src');
      try { el.load(); } catch (_) { /* fine */ }
      if (url) URL.revokeObjectURL(url);
      url = '';
      index = -1;
      prefs.current = null;
    } else if (i < index) {
      index--;
    }
    songs.splice(i, 1);
    shuffleBag = [];
    await E.media.removeFile(s.id).catch(() => {});
    await save();
    render();
  }

  function move(from, to) {
    if (from === to || from < 0 || to < 0 || from >= songs.length || to > songs.length) return;
    const cur = songs[index];
    const [s] = songs.splice(from, 1);
    songs.splice(to > from ? to - 1 : to, 0, s);
    index = cur ? songs.indexOf(cur) : -1;
    save();
    render();
  }

  const save = () => E.media.set('songs', songs).catch(() => {});
  const savePrefs = () => E.media.set('playerPrefs', { ...prefs }).catch(() => {});

  /* ---------- controls ---------- */
  function toggle() {
    if (!songs.length) { $('songFile').click(); return; }
    if (index < 0 || !el.getAttribute('src')) { load(index >= 0 ? index : 0); return; }
    if (el.paused) el.play().catch((err) => toast(`Couldn't play: ${err && err.message ? err.message : err}`));
    else el.pause();
  }
  function seek(t) {
    const d = duration();
    if (!el.getAttribute('src') || !d) return;
    try { el.currentTime = Math.max(0, Math.min(d - 0.05, t)); } catch (_) { /* not seekable yet */ }
    renderProgress();
  }
  const skip = (dt) => seek(el.currentTime + dt);

  function pickNext(dir) {
    const n = songs.length;
    if (!n) return -1;
    if (prefs.shuffle && n > 1) {
      if (!shuffleBag.length) {
        shuffleBag = songs.map((_, i) => i).filter((i) => i !== index);
        for (let i = shuffleBag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffleBag[i], shuffleBag[j]] = [shuffleBag[j], shuffleBag[i]]; }
      }
      return shuffleBag.pop();
    }
    return (index + dir + n) % n;
  }
  function next(auto = false) {
    if (!songs.length) return;
    if (auto && prefs.loop === 'one') { seek(0); el.play().catch(() => {}); return; }
    if (auto && prefs.loop === 'off' && !prefs.shuffle && index === songs.length - 1) { render(); return; } // end of the list
    load(pickNext(1));
  }
  function prev() {
    if (!songs.length) return;
    if (el.currentTime > 3 || songs.length === 1) { seek(0); return; }
    load(pickNext(-1));
  }
  function setVolume(v) {
    prefs.volume = Math.max(0, Math.min(1, v));
    if (graph) graph.gain.gain.setTargetAtTime(prefs.volume, graph.ctx.currentTime, 0.02);
    else el.volume = prefs.volume;
    savePrefs();
  }
  function setRate(r) {
    prefs.rate = r;
    el.playbackRate = el.defaultPlaybackRate = r;
    savePrefs();
  }
  function cycleLoop() {
    prefs.loop = prefs.loop === 'all' ? 'one' : prefs.loop === 'one' ? 'off' : 'all';
    savePrefs();
    render();
  }
  function toggleShuffle() {
    prefs.shuffle = !prefs.shuffle;
    shuffleBag = [];
    savePrefs();
    render();
  }

  /* ---------- drawing ---------- */
  let hoverX = null;
  function drawWave() {
    const c = $('plWave');
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const s = songs[index];
    const peaks = s && s.peaks && s.peaks.length ? s.peaks : null;
    const d = duration();
    const pos = d && el.getAttribute('src') ? el.currentTime / d : 0;
    const css = getComputedStyle(c);
    const rest = css.getPropertyValue('--wave-rest').trim() || 'rgba(255,255,255,0.16)';
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, css.getPropertyValue('--wave-a').trim() || '#8b7cff');
    grad.addColorStop(1, css.getPropertyValue('--wave-b').trim() || '#45c3ff');
    const bar = 3;
    const gap = 2;
    const n = Math.max(1, Math.floor((w + gap) / (bar + gap)));
    for (let i = 0; i < n; i++) {
      let v = 0.18;
      if (peaks) {
        const a = Math.floor((i / n) * peaks.length);
        const b = Math.max(a + 1, Math.floor(((i + 1) / n) * peaks.length));
        v = 0;
        for (let k = a; k < b; k++) v = Math.max(v, peaks[k] || 0);
      }
      const bh = Math.max(3, v * (h - 6));
      const x = i * (bar + gap);
      g.fillStyle = (i + 0.5) / n <= pos ? grad : rest;
      g.beginPath();
      if (g.roundRect) g.roundRect(x, (h - bh) / 2, bar, bh, 1.5);
      else g.rect(x, (h - bh) / 2, bar, bh);
      g.fill();
    }
    if (hoverX !== null && d) {
      g.fillStyle = css.getPropertyValue('--wave-cursor').trim() || '#fff';
      g.fillRect(Math.round(hoverX) - 0.5, 2, 1.5, h - 4);
    }
  }

  function renderProgress() {
    const d = duration();
    const t = el.getAttribute('src') ? el.currentTime : 0;
    $('tCur').textContent = fmt(t);
    $('tDur').textContent = fmt(d);
    const wave = $('plWave');
    wave.setAttribute('aria-valuemax', String(Math.round(d)));
    wave.setAttribute('aria-valuenow', String(Math.round(t)));
    wave.setAttribute('aria-valuetext', `${fmt(t)} of ${fmt(d)}`);
    drawWave();
    if ('mediaSession' in navigator && d && navigator.mediaSession.setPositionState) {
      try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(t, d), playbackRate: prefs.rate }); } catch (_) { /* fine */ }
    }
  }

  function loop() {
    renderProgress();
    raf = !el.paused && document.visibilityState === 'visible' ? requestAnimationFrame(loop) : 0;
  }

  function routeText() {
    const st = E.studio;
    const live = st && st.live && st.live.running;
    const s = st && st.settings ? st.settings() : {};
    if (!live || !graph) return { on: false, text: 'Only you hear it · start the voice changer to play it into the call' };
    if (s.musicToCall === false) return { on: false, text: 'Only you hear it · "Send music to the call" is off' };
    return { on: true, text: 'Playing into the call too' };
  }

  function render() {
    const s = songs[index];
    const playing = !!s && !el.paused && !el.ended;
    $('npTitle').textContent = s ? s.name : songs.length ? 'Pick a song' : 'No songs yet';
    const route = routeText();
    $('npSub').textContent = s ? route.text : songs.length ? `${songs.length} song${songs.length === 1 ? '' : 's'} in your playlist` : 'Add songs to play them to yourself and your friends';
    $('npRoute').classList.toggle('on', !!s && route.on);
    $('npRoute').hidden = !s;
    $('npArt').classList.toggle('playing', playing);
    $('player').classList.toggle('is-playing', playing);
    $('player').classList.toggle('empty', !songs.length);
    const play = $('plPlay');
    setIcon(play, playing ? 'pause' : 'play');
    play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    play.title = playing ? 'Pause' : 'Play';
    const loopBtn = $('plLoop');
    setIcon(loopBtn, prefs.loop === 'one' ? 'repeatOne' : 'repeat');
    loopBtn.classList.toggle('on', prefs.loop !== 'off');
    loopBtn.title = prefs.loop === 'all' ? 'Repeat: whole playlist' : prefs.loop === 'one' ? 'Repeat: this song' : 'Repeat: off';
    loopBtn.setAttribute('aria-label', loopBtn.title);
    $('plShuffle').classList.toggle('on', prefs.shuffle);
    $('plShuffle').setAttribute('aria-pressed', String(prefs.shuffle));
    for (const id of ['plPrev', 'plBack', 'plFwd', 'plNext']) $(id).disabled = !songs.length;
    $('plVolume').value = prefs.volume;
    $('plVolume').style.setProperty('--fill', `${prefs.volume * 100}%`);
    $('plVolume').nextElementSibling.textContent = `${Math.round(prefs.volume * 100)}%`;
    $('plRate').value = String(prefs.rate);
    renderList(playing);
    renderProgress();
    if (playing && !raf) raf = requestAnimationFrame(loop);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = s ? (playing ? 'playing' : 'paused') : 'none';
      if (s && typeof MediaMetadata !== 'undefined' && navigator.mediaSession.metadata?.title !== s.name) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: 'Easy Browser Voice Changer' });
      }
    }
  }

  let dragFrom = -1;
  function renderList(playing) {
    const list = $('playlist');
    list.textContent = '';
    songs.forEach((s, i) => {
      const cur = i === index;
      const li = document.createElement('li');
      li.className = `song${cur ? ' current' : ''}`;
      li.draggable = true;
      li.dataset.i = String(i);
      const num = document.createElement('span');
      num.className = 'song-num';
      if (cur && playing) {
        num.classList.add('eq');
        num.innerHTML = '<i></i><i></i><i></i>';
      } else {
        num.textContent = String(i + 1);
      }
      const grip = document.createElement('span');
      grip.className = 'song-grip';
      grip.append(icon('grip'));
      grip.title = 'Drag to reorder';
      const name = document.createElement('button');
      name.type = 'button';
      name.className = 'song-name';
      name.textContent = s.name;
      name.title = cur && playing ? 'Pause' : `Play “${s.name}”`;
      name.addEventListener('click', () => (cur ? toggle() : load(i)));
      const dur = document.createElement('span');
      dur.className = 'song-dur';
      dur.textContent = s.duration ? fmt(s.duration) : '';
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon-btn song-del';
      del.title = `Remove “${s.name}”`;
      del.setAttribute('aria-label', del.title);
      del.append(icon('x'));
      del.addEventListener('click', (e) => { e.stopPropagation(); remove(i); });
      li.append(grip, num, name, dur, del);
      li.addEventListener('dragstart', (e) => { dragFrom = i; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-ebvc-song', String(i)); });
      li.addEventListener('dragend', () => { dragFrom = -1; li.classList.remove('dragging'); });
      li.addEventListener('dragover', (e) => {
        if (dragFrom < 0) return;
        e.preventDefault();
        const after = e.offsetY > li.clientHeight / 2;
        li.classList.toggle('drop-before', !after);
        li.classList.toggle('drop-after', after);
      });
      li.addEventListener('dragleave', () => li.classList.remove('drop-before', 'drop-after'));
      li.addEventListener('drop', (e) => {
        if (dragFrom < 0) return;
        e.preventDefault();
        e.stopPropagation();
        const after = e.offsetY > li.clientHeight / 2;
        move(dragFrom, i + (after ? 1 : 0));
      });
      list.append(li);
    });
  }

  /* ---------- wiring ---------- */
  function holdSkip(btn, dir) {
    let timer = 0;
    let rep = 0;
    let held = false;
    const end = () => { clearTimeout(timer); clearInterval(rep); timer = rep = 0; };
    btn.addEventListener('pointerdown', () => {
      held = false;
      end();
      timer = setTimeout(() => { held = true; rep = setInterval(() => skip(dir * 5), 160); }, 450);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, end);
    btn.addEventListener('click', () => { if (held) { held = false; return; } skip(dir * SKIP); });
  }

  function wireWave() {
    const c = $('plWave');
    let down = false;
    const at = (e) => {
      const r = c.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    };
    const tip = $('plWaveTip');
    const showTip = (e) => {
      const d = duration();
      const r = c.getBoundingClientRect();
      hoverX = e.clientX - r.left;
      if (d) {
        tip.textContent = fmt(at(e) * d);
        tip.style.left = `${Math.max(18, Math.min(r.width - 18, hoverX))}px`;
        tip.hidden = false;
      }
      drawWave();
    };
    c.addEventListener('pointerdown', (e) => {
      if (!el.getAttribute('src')) return;
      down = true;
      c.setPointerCapture(e.pointerId);
      seek(at(e) * duration());
    });
    c.addEventListener('pointermove', (e) => {
      showTip(e);
      if (down) seek(at(e) * duration());
    });
    const up = () => { down = false; };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { if (!down) { hoverX = null; tip.hidden = true; drawWave(); } });
    c.addEventListener('keydown', (e) => {
      const d = duration();
      if (e.key === 'ArrowLeft') skip(-5);
      else if (e.key === 'ArrowRight') skip(5);
      else if (e.key === 'PageDown') skip(-30);
      else if (e.key === 'PageUp') skip(30);
      else if (e.key === 'Home') seek(0);
      else if (e.key === 'End' && d) seek(d - 1);
      else if (e.key === ' ' || e.key === 'Enter') toggle();
      else return;
      e.preventDefault();
    });
    new ResizeObserver(() => drawWave()).observe(c);
  }

  function wire() {
    for (const [id, name] of [['plShuffle', 'shuffle'], ['plPrev', 'prev'], ['plBack', 'back'], ['plFwd', 'fwd'], ['plNext', 'next']]) setIcon($(id), name);
    $('addSongBtn').addEventListener('click', () => $('songFile').click());
    $('songFile').addEventListener('change', (e) => { const f = e.target.files; if (f && f.length) addFiles(f); e.target.value = ''; });
    $('playerEmpty').addEventListener('click', () => $('songFile').click());
    $('plPlay').addEventListener('click', toggle);
    $('plPrev').addEventListener('click', prev);
    $('plNext').addEventListener('click', () => next(false));
    holdSkip($('plBack'), -1);
    holdSkip($('plFwd'), 1);
    $('plLoop').addEventListener('click', cycleLoop);
    $('plShuffle').addEventListener('click', toggleShuffle);
    $('plVolume').addEventListener('input', (e) => {
      setVolume(+e.target.value);
      e.target.style.setProperty('--fill', `${prefs.volume * 100}%`);
      e.target.nextElementSibling.textContent = `${Math.round(prefs.volume * 100)}%`;
    });
    $('plRate').addEventListener('change', (e) => setRate(+e.target.value));
    wireWave();
    // Drop songs onto the player.
    const sec = $('sec-player');
    sec.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); sec.classList.add('drop-songs'); } });
    sec.addEventListener('dragleave', (e) => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('drop-songs'); });
    sec.addEventListener('drop', () => sec.classList.remove('drop-songs'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !el.paused && !raf) raf = requestAnimationFrame(loop); });
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      const set = (a, fn) => { try { ms.setActionHandler(a, fn); } catch (_) { /* not supported */ } };
      set('play', () => { if (el.paused) toggle(); });
      set('pause', () => { if (!el.paused) el.pause(); });
      set('previoustrack', prev);
      set('nexttrack', () => next(false));
      set('seekbackward', (d) => skip(-(d.seekOffset || SKIP)));
      set('seekforward', (d) => skip(d.seekOffset || SKIP));
      set('seekto', (d) => seek(d.seekTime));
    }
  }

  async function init() {
    wire();
    try {
      const [list, saved] = await Promise.all([E.media.get('songs'), E.media.get('playerPrefs')]);
      if (Array.isArray(list)) songs = list.filter((s) => s && s.id);
      if (saved && typeof saved === 'object') Object.assign(prefs, saved);
    } catch (_) { /* storage unavailable (e.g. some private windows): the player still works for this visit */ }
    el.volume = prefs.volume;
    el.playbackRate = el.defaultPlaybackRate = prefs.rate;
    const i = songs.findIndex((s) => s.id === prefs.current);
    if (i >= 0) await load(i, false).catch(() => {});
    render();
  }

  E.player = {
    attach,
    detach,
    addFiles,
    toggle,
    play: (i) => load(i ?? Math.max(0, index)),
    pause: () => el.pause(),
    seek,
    skip,
    next: () => next(false),
    prev,
    remove,
    move,
    setVolume,
    setRate,
    render,
    get state() {
      return { songs: songs.map((s) => ({ ...s, peaks: undefined, hasWave: !!s.peaks })), index, playing: !el.paused && !el.ended, time: el.currentTime, duration: duration(), routed: !!graph, prefs: { ...prefs } };
    },
    ready: init(),
  };
})();
