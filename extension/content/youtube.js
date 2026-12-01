/*
 * Easy Browser Voice Changer — "Record to soundboard" bar on YouTube.
 *
 * Shown only on a video the user opened from the Studio (From YouTube / pasted link).
 * It records the video's sound while it plays (like a screen recorder: a 10 s clip
 * takes 10 s), then hands the clip to the Studio, which opens it in the trim window.
 * Nothing is downloaded from YouTube's servers and nothing leaves the computer.
 *
 * Note: must not share script files with other content-script entries in manifest.json
 * (Chrome injects a given file only once per frame), so it talks to storage directly.
 */
(() => {
  'use strict';
  if (window.__ebvcYouTube) return;
  window.__ebvcYouTube = true;

  const api = globalThis.browser || globalThis.chrome;
  const MAX_SECONDS = 60;
  const REQUEST_TTL = 30 * 60 * 1000; // the Studio's "open this video" request lasts 30 minutes

  let host = null;
  let ui = null;
  let rec = null; // active recording
  let capture = null; // { video, stream, monitor }
  let lastUrl = location.href;

  /* ---------- page helpers ---------- */

  const videoId = () => {
    const u = new URL(location.href);
    const v = u.searchParams.get('v');
    if (v) return v;
    const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{6,})/);
    return m ? m[1] : null;
  };
  const findVideo = () => {
    const all = [...document.querySelectorAll('video')];
    return all.find((v) => !v.paused && v.readyState > 1)
      || document.querySelector('#movie_player video, video.html5-main-video')
      || all[0] || null;
  };
  const isAd = () => !!document.querySelector('#movie_player.ad-showing, .html5-video-player.ad-showing');
  const videoTitle = () => {
    const h = document.querySelector('h1.ytd-watch-metadata, h1.title, #title h1');
    const t = (h && h.textContent.trim()) || document.title.replace(/\s*-\s*YouTube( Music)?$/, '');
    return t.replace(/\s+/g, ' ').trim().slice(0, 40) || 'YouTube clip';
  };
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  /* ---------- the bar (Shadow DOM so YouTube's styles can't touch it) ---------- */

  const CSS = `
    :host { all: initial; }
    .bar {
      display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 14px;
      border-radius: 999px; background: #17171c; color: #f2f2f5; box-shadow: 0 10px 40px rgba(0,0,0,.35);
      font: 500 13px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, Ubuntu, sans-serif; white-space: nowrap;
    }
    .logo { display: inline-flex; gap: 2px; align-items: center; height: 14px; }
    .logo i { display: block; width: 3px; border-radius: 2px; background: #8b8cf3; }
    .msg { color: #c9c9d1; }
    .time { font-variant-numeric: tabular-nums; color: #fff; min-width: 76px; text-align: right; }
    .time:empty { display: none; }
    button {
      display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px; border: 0; border-radius: 999px;
      font: inherit; font-weight: 600; cursor: pointer;
    }
    .rec { background: #e5484d; color: #fff; }
    .rec:hover { filter: brightness(1.08); }
    .rec[disabled] { opacity: .5; cursor: default; }
    .rec .dot { width: 9px; height: 9px; border-radius: 50%; background: #fff; }
    .rec.stop .dot { border-radius: 2px; }
    .rec.recording .dot { animation: pulse 1s infinite; }
    .x { width: 32px; padding: 0; justify-content: center; background: transparent; color: #9a9aa5; font-size: 18px; font-weight: 400; }
    .x:hover { background: rgba(255,255,255,.08); color: #fff; }
    @keyframes pulse { 50% { opacity: .35; } }
  `;

  function build() {
    host = document.createElement('div');
    host.id = 'ebvc-yt-bar';
    host.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;';
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const bar = document.createElement('div');
    bar.className = 'bar';
    const logo = document.createElement('span');
    logo.className = 'logo';
    for (const h of [6, 11, 14, 9]) {
      const i = document.createElement('i');
      i.style.height = `${h}px`;
      logo.append(i);
    }
    const msg = document.createElement('span');
    msg.className = 'msg';
    const time = document.createElement('span');
    time.className = 'time';
    const btn = document.createElement('button');
    btn.className = 'rec';
    btn.type = 'button';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const label = document.createElement('span');
    btn.append(dot, label);
    const close = document.createElement('button');
    close.className = 'x';
    close.type = 'button';
    close.title = 'Close';
    close.textContent = '×';
    bar.append(logo, msg, time, btn, close);
    root.append(style, bar);
    btn.addEventListener('click', () => (rec ? stopRecording() : startRecording()));
    close.addEventListener('click', async () => {
      if (rec) await stopRecording(true);
      hide();
      api.storage.local.remove('ytRequest');
    });
    ui = { msg, time, btn, label };
  }

  function show() {
    if (!host) build();
    if (!host.isConnected) document.documentElement.append(host);
    if (!rec) setIdle();
  }
  function hide() {
    if (host) host.remove();
  }
  function setIdle(message) {
    ui.msg.textContent = message || 'Play to where your clip starts, then press Record.';
    ui.time.textContent = '';
    ui.label.textContent = 'Record';
    ui.btn.className = 'rec';
    ui.btn.disabled = false;
  }

  /* ---------- recording ---------- */

  function getCapture(video) {
    if (capture && capture.video === video) return capture;
    const stream = video.captureStream ? video.captureStream() : video.mozCaptureStream();
    let monitor = null;
    if (!video.captureStream) {
      // Firefox stops playing a captured video's sound to the speakers, so we play it ourselves.
      const ac = new AudioContext();
      const gain = ac.createGain();
      const connect = () => {
        if (stream.getAudioTracks().length && !monitor.source) {
          monitor.source = ac.createMediaStreamSource(stream);
          monitor.source.connect(gain);
        }
      };
      gain.connect(ac.destination);
      const sync = () => { gain.gain.value = video.muted ? 0 : video.volume; };
      video.addEventListener('volumechange', sync);
      sync();
      monitor = { ac, gain, source: null, connect };
      stream.addEventListener('addtrack', connect);
      connect();
    }
    capture = { video, stream, monitor };
    return capture;
  }

  const waitForAudio = (stream, ms) => new Promise((resolve) => {
    if (stream.getAudioTracks().length) return resolve(true);
    const done = () => resolve(stream.getAudioTracks().length > 0);
    stream.addEventListener('addtrack', done, { once: true });
    setTimeout(done, ms);
  });

  async function startRecording() {
    const video = findVideo();
    if (!video) return setIdle("Couldn't find the video on this page.");
    if (isAd()) return setIdle('Wait for the ad to finish, then press Record.');
    let cap;
    try {
      cap = getCapture(video);
    } catch (_) {
      return setIdle("This video's sound can't be recorded.");
    }
    if (video.paused) await video.play().catch(() => {});
    if (!(await waitForAudio(cap.stream, 2000))) return setIdle("Couldn't hear this video. Make sure it's playing.");
    if (cap.monitor) {
      cap.monitor.connect();
      cap.monitor.ac.resume().catch(() => {});
    }
    const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/ogg']
      .find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
    let mr;
    try {
      mr = new MediaRecorder(new MediaStream(cap.stream.getAudioTracks()), mime ? { mimeType: mime } : undefined);
    } catch (_) {
      return setIdle("This browser can't record here.");
    }
    const chunks = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((r) => { mr.onstop = r; });
    mr.start(250);
    rec = { mr, chunks, stopped, video, started: performance.now(), timer: 0, mime: mr.mimeType || mime || 'audio/webm' };
    rec.timer = setInterval(tick, 200);
    ui.msg.textContent = 'Recording… press Stop at the end of your clip.';
    ui.label.textContent = 'Stop';
    ui.btn.className = 'rec stop recording';
    tick();
  }

  function tick() {
    if (!rec) return;
    const s = (performance.now() - rec.started) / 1000;
    ui.time.textContent = `${fmt(s)} / ${fmt(MAX_SECONDS)}`;
    if (s >= MAX_SECONDS) stopRecording();
  }

  async function stopRecording(discard = false) {
    const r = rec;
    if (!r) return;
    rec = null;
    clearInterval(r.timer);
    try { r.mr.stop(); } catch (_) { /* already stopped */ }
    await r.stopped;
    r.video.pause();
    if (discard) return;
    const blob = new Blob(r.chunks, { type: r.mime.split(';')[0] });
    if (blob.size < 2000) return setIdle('Nothing was recorded. Make sure the video is playing, then try again.');
    ui.btn.disabled = true;
    ui.msg.textContent = 'Sending to your soundboard…';
    try {
      const data = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(blob);
      });
      await api.storage.local.set({ ytClip: { name: videoTitle(), mime: blob.type, data, n: Date.now() } });
      api.runtime.sendMessage({ type: 'yt-clip-ready' }).catch(() => {});
      setIdle('Sent! Trim it in the Studio. Record another part any time.');
    } catch (_) {
      setIdle("Couldn't send the clip. Is the extension still running?");
    }
  }

  /* ---------- only on videos the Studio asked for ---------- */

  async function check() {
    const id = videoId();
    if (!id) return rec ? null : hide();
    let req;
    try {
      ({ ytRequest: req } = await api.storage.local.get('ytRequest'));
    } catch (_) {
      return; // extension was reloaded; this old script can't talk to it anymore
    }
    if (req && req.videoId === id && Date.now() - req.at < REQUEST_TTL) show();
    else if (!rec) hide();
  }

  // YouTube is a single-page app, so watch for in-page navigation too.
  document.addEventListener('yt-navigate-finish', check);
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      check();
    }
  }, 1000);
  api.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.ytRequest) check(); });
  check();
})();
