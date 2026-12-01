/*
 * Easy Browser Voice Changer — background: keyboard shortcuts, toolbar badge, first-run page.
 * Chrome runs this as a service worker (importScripts below); Firefox loads the shared
 * scripts first via manifest "background.scripts".
 */
(() => {
  'use strict';
  if (typeof importScripts === 'function' && !(globalThis.EBVC && globalThis.EBVC.store)) {
    importScripts('shared/presets.js', 'shared/store.js');
  }
  const E = globalThis.EBVC;
  const api = E.ext;

  api.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') api.tabs.create({ url: api.runtime.getURL('studio/studio.html#setup') });
    updateBadge();
  });
  api.runtime.onStartup?.addListener(updateBadge);

  api.commands.onCommand.addListener(async (command) => {
    const { settings, customVoices, sounds } = await E.loadState();
    if (command === 'toggle-voice') return E.updateSettings({ enabled: !settings.enabled });
    if (command === 'next-voice') {
      const all = E.allVoices(customVoices);
      const i = all.findIndex((v) => v.id === settings.voiceId);
      return E.updateSettings({ voiceId: all[(i + 1) % all.length].id, enabled: true });
    }
    if (command === 'stop-sounds') return E.sendCommand({ type: 'stop' });
    if (command === 'toggle-mute') return E.updateSettings({ micMuted: !settings.micMuted });
    if (command === 'random-voice') {
      const all = E.allVoices(customVoices).filter((v) => v.id !== settings.voiceId);
      return E.updateSettings({ voiceId: all[Math.floor(Math.random() * all.length)].id, enabled: true });
    }
    const m = /^sound-(\d+)$/.exec(command);
    const sound = m && sounds[Number(m[1]) - 1];
    if (sound) E.sendCommand({ type: 'play', id: sound.id });
  });

  // A YouTube clip was recorded: bring the Studio forward (or open it) so it can be trimmed.
  api.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== 'yt-clip-ready') return;
    (async () => {
      try {
        const r = await api.runtime.sendMessage({ type: 'focus-studio' });
        if (r && r.ok) return;
      } catch (_) { /* no Studio tab open */ }
      api.tabs.create({ url: api.runtime.getURL('studio/studio.html') });
    })();
  });

  E.store.onChanged((changes) => {
    if (changes.settings) updateBadge();
  });

  async function updateBadge() {
    const { settings } = await E.loadState();
    const off = !settings.enabled;
    await api.action.setBadgeText({ text: settings.micMuted ? 'mute' : off ? 'off' : '' });
    await api.action.setBadgeBackgroundColor({ color: '#71717a' });
  }
})();
