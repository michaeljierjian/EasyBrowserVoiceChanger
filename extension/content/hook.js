/*
 * Easy Browser Voice Changer — website mode (runs in the page's own world).
 *
 * When a site asks for your microphone, we let the browser hand us the real mic,
 * run it through the voice engine, and give the site the processed stream instead.
 * The site can't tell the difference. Settings arrive from bridge.js (the extension
 * side) via window.postMessage; nothing is sent until the site actually opens the mic.
 */
(() => {
  'use strict';
  const E = globalThis.EBVC;
  if (!E || !E.Engine || E.__hookInstalled) return;
  E.__hookInstalled = true;

  const proto = globalThis.MediaDevices && MediaDevices.prototype;
  if (!proto || typeof proto.getUserMedia !== 'function') return;
  const nativeGUM = proto.getUserMedia;
  const nativeEnumerate = proto.enumerateDevices;
  const nativeStop = MediaStreamTrack.prototype.stop;
  const nativeClone = MediaStreamTrack.prototype.clone;
  const log = (...a) => console.info('[Voice Changer]', ...a);

  const post = (msg) => window.postMessage({ ebvc: 'to-ext', ...msg }, '*');

  /* ---------- state from the extension ---------- */
  let state = null; // { settings, voice }
  let waiters = [];
  const getState = () => {
    if (state) return Promise.resolve(state);
    post({ type: 'hello' });
    return new Promise((resolve) => {
      waiters.push(resolve);
      setTimeout(() => resolve(state), 1500); // extension not answering → leave the mic alone
    });
  };
  const effective = () => {
    const s = state.settings;
    return { ...s, enabled: s.enabled && s.websiteMode };
  };

  /* ---------- audio sessions (one per mic stream handed to the site) ---------- */
  let ctx = null;
  const sessions = new Set();
  E.__sessions = sessions; // read-only peek for the automated tests
  const getCtx = () => {
    if (!ctx || ctx.state === 'closed') {
      ctx = E.createContext();
      const resume = () => {
        if (ctx.state === 'suspended' && sessions.size) ctx.resume().catch(() => {});
      };
      for (const ev of ['pointerdown', 'keydown']) {
        window.addEventListener(ev, resume, { capture: true, passive: true });
      }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };

  const def = (obj, name, value) =>
    Object.defineProperty(obj, name, { value, configurable: true, writable: true });

  /** Make our processed track behave like the real mic track (stop, settings, label…). */
  function wrapTrack(track, session) {
    session.refs++;
    let stopped = false;
    def(track, 'stop', function stop() {
      nativeStop.call(this);
      if (!stopped) {
        stopped = true;
        release(session);
      }
    });
    def(track, 'clone', function clone() {
      const copy = nativeClone.call(this);
      wrapTrack(copy, session);
      return copy;
    });
    def(track, 'getSettings', () => session.mic.getSettings());
    def(track, 'getConstraints', () => session.mic.getConstraints());
    def(track, 'getCapabilities', () => (session.mic.getCapabilities ? session.mic.getCapabilities() : {}));
    def(track, 'applyConstraints', (c) => session.mic.applyConstraints(c));
    Object.defineProperty(track, 'label', { get: () => session.mic.label, configurable: true });
  }

  function createSession(track) {
    const c = getCtx();
    const engine = new E.Engine(c);
    engine.setMic(new MediaStream([track]));
    engine.apply(effective(), state.voice);
    if (music?.stream) engine.setMusic(music.stream);
    const out = engine.stream.getAudioTracks()[0];
    const session = { engine, mic: track, out, refs: 0, disposed: false };
    sessions.add(session);
    wrapTrack(out, session);
    track.addEventListener('ended', () => release(session, true));
    refresh();
    log('voice changer attached to', track.label || 'microphone');
    return session;
  }

  function release(session, force = false) {
    if (session.disposed) return;
    if (!force && --session.refs > 0) return;
    session.disposed = true;
    sessions.delete(session);
    session.engine.dispose();
    nativeStop.call(session.mic);
    refresh();
    if (!sessions.size && ctx) ctx.suspend().catch(() => {});
  }

  /** Newest session gets the speaker monitor; tell the bridge if we're live; sync music. */
  function refresh() {
    const list = [...sessions];
    list.forEach((s, i) => s.engine.setMonitor(i === list.length - 1));
    post({ type: 'active', active: list.length > 0 });
    syncMusic();
  }

  /* ---------- music (e.g. Spotify routed into a virtual device) ---------- */
  let music = null; // { label, stream|null }
  let musicToken = null;
  async function syncMusic() {
    const s = state && effective();
    const want = sessions.size && s && s.websiteMode && s.musicSource === 'device' ? s.musicDeviceLabel || '' : '';
    if (music && music.label === want) return;
    stopMusic();
    if (!want) return;
    const token = (musicToken = {});
    music = { label: want, stream: null };
    try {
      const devices = await nativeEnumerate.call(navigator.mediaDevices);
      const dev = devices.find((d) => d.kind === 'audioinput' && d.label === want);
      if (!dev) return log('music device not found on this site:', want);
      const stream = await nativeGUM.call(navigator.mediaDevices, {
        audio: { deviceId: { exact: dev.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (token !== musicToken || !sessions.size) {
        stream.getTracks().forEach((t) => nativeStop.call(t));
        return;
      }
      music.stream = stream;
      for (const se of sessions) se.engine.setMusic(stream);
    } catch (err) {
      log('music source unavailable:', err && err.message);
    }
  }
  function stopMusic() {
    musicToken = null;
    if (music?.stream) music.stream.getTracks().forEach((t) => nativeStop.call(t));
    music = null;
    for (const se of sessions) se.engine.setMusic(null);
  }

  /* ---------- your own background sounds (sent once by the bridge) ---------- */
  const customBackgrounds = new Map(); // id → ArrayBuffer
  E.loadBackgroundData = async (id) => {
    const data = customBackgrounds.get(id);
    return data ? data.slice(0) : null; // a copy: decoding uses up the buffer it's given
  };

  /* ---------- messages from the extension ---------- */
  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const m = e.data;
    if (!m || m.ebvc !== 'to-page') return;
    if (m.type === 'state') {
      if (m.workletUrl && !E.PITCH_WORKLET_URL) E.PITCH_WORKLET_URL = m.workletUrl;
      if (m.background && m.background.buffer instanceof ArrayBuffer) customBackgrounds.set(m.background.id, m.background.buffer);
      const settings = { ...E.DEFAULT_SETTINGS, ...m.settings };
      state = { settings, voice: E.findVoice(settings.voiceId, m.customVoice ? [E.normalizeVoice(m.customVoice)] : []) };
      waiters.splice(0).forEach((r) => r(state));
      for (const s of sessions) s.engine.apply(effective(), state.voice);
      syncMusic();
    } else if (m.type === 'play') {
      if (!sessions.size || !state?.settings.websiteMode) return;
      const c = getCtx();
      const pending = m.buffer ? E.decodeSound(c, m.id, m.buffer) : E.cachedSound(c, m.id);
      if (!pending) return post({ type: 'missing', id: m.id });
      pending
        .then((buf) => { for (const s of sessions) s.engine.playSound(m.id, buf, m.opts || {}); })
        .catch((err) => log('could not play sound:', err && err.message));
    } else if (m.type === 'stop') {
      for (const s of sessions) s.engine.stopSounds();
    }
  });

  /* ---------- the hook ---------- */
  const isStudio = () => !!document.querySelector('meta[name="ebvc-studio"]');

  async function maybeProcess(stream, constraints) {
    if (!constraints || !constraints.audio || isStudio()) return stream;
    const track = stream.getAudioTracks()[0];
    if (!track || E.isVirtualDevice(track.label)) return stream; // already a voice-changed mic
    const st = await getState();
    if (!st || !st.settings.websiteMode) return stream;
    // Smooth pitch shifter if this site allows it (some block worklets); otherwise the built-in one.
    await Promise.race([E.loadPitchWorklet(getCtx()), new Promise((r) => setTimeout(r, 1500))]);
    const session = createSession(track);
    return new MediaStream([session.out, ...stream.getVideoTracks()]);
  }

  proto.getUserMedia = async function getUserMedia(constraints) {
    const stream = await nativeGUM.call(this, constraints);
    try {
      return await maybeProcess(stream, constraints);
    } catch (err) {
      console.warn('[Voice Changer] passing the real mic through:', err);
      return stream;
    }
  };
})();
