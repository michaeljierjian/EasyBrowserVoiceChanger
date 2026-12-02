/*
 * Easy Browser Voice Changer — bridge between the extension and website mode.
 * Runs in the extension's isolated content-script world. Only talks to hook.js after
 * the page has opened the mic, and only sends what the voice changer needs.
 * Note: must not share script files with the page-world entry in manifest.json
 * (Chrome injects a given file only once per frame), so it only loads store.js.
 */
(() => {
  'use strict';
  const E = globalThis.EBVC;
  if (!E || !E.store || E.__bridgeInstalled) return;
  E.__bridgeInstalled = true;

  let subscribed = false; // page has asked for settings (it opened the mic)
  let pageActive = false; // page has a live voice-changed mic right now
  let sounds = [];
  let lastPlay = null;
  const sentSounds = new Set();
  const sentBackgrounds = new Set();

  const post = (msg) => window.postMessage({ ebvc: 'to-page', ...msg }, '*'); // plain copy (works in every browser)

  async function sendState() {
    const st = await E.loadState();
    sounds = st.sounds;
    const { micDeviceLabel, outputDeviceLabel, ...settings } = st.settings; // the page doesn't need these
    const customVoice = st.customVoices.find((v) => v.id === settings.voiceId) || null; // only the active one
    let workletUrl = '';
    try { workletUrl = E.ext.runtime.getURL('shared/pitch-worklet.js'); } catch (_) { /* extension reloaded */ }
    // Your own background sound: send its audio once (the built-in ones are made on the page).
    let background = null;
    const bgId = settings.backgroundId;
    if (E.isCustomBackground(bgId) && !sentBackgrounds.has(bgId)) {
      const buffer = await E.loadBackgroundData(bgId).catch(() => null);
      if (buffer) {
        background = { id: bgId, buffer };
        sentBackgrounds.add(bgId);
      }
    }
    post({ type: 'state', settings, customVoice, workletUrl, background });
  }

  async function handleCommand(cmd) {
    if (!pageActive || !cmd) return;
    if (cmd.type === 'stop') return post({ type: 'stop' });
    if (cmd.type !== 'play') return;
    const meta = sounds.find((s) => s.id === cmd.id);
    if (!meta) return;
    lastPlay = { cmd, at: Date.now() };
    const opts = { volume: meta.volume ?? 1, mode: meta.mode || 'restart', loop: !!meta.loop, target: meta.target || 'all' };
    if (sentSounds.has(cmd.id)) return post({ type: 'play', id: cmd.id, opts });
    const buffer = await E.loadSoundData(cmd.id);
    if (!buffer) return;
    sentSounds.add(cmd.id);
    post({ type: 'play', id: cmd.id, opts, buffer });
  }

  E.store.onChanged((changes) => {
    if (subscribed && (changes.settings || changes.customVoices || changes.sounds)) sendState();
    for (const k of Object.keys(changes)) if (k.startsWith('bgsound:') && !changes[k].newValue) sentBackgrounds.delete(k.slice(8));
    if (changes.cmd && changes.cmd.newValue) handleCommand(changes.cmd.newValue);
  });

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const m = e.data;
    if (!m || m.ebvc !== 'to-ext') return;
    if (m.type === 'hello') {
      subscribed = true;
      sendState();
    } else if (m.type === 'active') {
      pageActive = !!m.active;
    } else if (m.type === 'missing') {
      sentSounds.delete(m.id);
      if (lastPlay && lastPlay.cmd.id === m.id && Date.now() - lastPlay.at < 3000) handleCommand(lastPlay.cmd);
    }
  });
})();
