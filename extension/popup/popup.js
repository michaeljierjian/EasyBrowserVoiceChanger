/* Easy Browser Voice Changer — toolbar popup: quick voice/soundboard control from any tab. */
(() => {
  'use strict';
  const E = globalThis.EBVC;
  const api = E.ext;
  const $ = (id) => document.getElementById(id);
  const studioUrl = api.runtime.getURL('studio/studio.html');
  let showAll = false;
  let state = { settings: { ...E.DEFAULT_SETTINGS }, customVoices: [], sounds: [], customBackgrounds: [] };

  const button = (cls, text, onclick, title) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    if (title) b.title = title;
    b.addEventListener('click', onclick);
    return b;
  };

  function render() {
    const { settings, customVoices, sounds } = state;
    $('enabled').checked = settings.enabled;
    $('fxState').textContent = settings.enabled ? 'On' : 'Off';
    $('fxState').classList.toggle('off', !settings.enabled);
    $('websiteMode').checked = settings.websiteMode;

    document.documentElement.dataset.theme = settings.theme || 'dark';
    document.documentElement.dataset.motion = settings.animations === false ? 'off' : 'on';
    const bgSel = $('bgSelect');
    const bgs = [...E.BACKGROUNDS, ...(state.customBackgrounds || [])];
    if (bgSel.dataset.list !== bgs.map((b) => b.id).join('|')) {
      bgSel.dataset.list = bgs.map((b) => b.id).join('|');
      bgSel.textContent = '';
      for (const b of bgs) {
        const o = document.createElement('option');
        o.value = b.id;
        o.textContent = b.name;
        bgSel.append(o);
      }
    }
    bgSel.value = settings.backgroundId || 'none';
    $('muteBtn').classList.toggle('muted', !!settings.micMuted);
    $('muteBtn').textContent = settings.micMuted ? 'Unmute' : 'Mute';

    // Pinned voices first (like the Studio's home screen); "More" shows the whole library.
    const all = E.allVoices(customVoices);
    const pins = Array.isArray(settings.pinnedVoices) ? settings.pinnedVoices : E.DEFAULT_PINNED;
    let list = pins.map((id) => all.find((v) => v.id === id)).filter(Boolean);
    const cur = all.find((v) => v.id === settings.voiceId);
    if (cur && !list.includes(cur)) list.push(cur);
    if (showAll) list = all;
    const voices = $('voices');
    voices.textContent = '';
    for (const v of list) {
      voices.append(button(`chip${v.id === settings.voiceId ? ' active' : ''}`, v.name,
        () => E.updateSettings({ voiceId: v.id, enabled: true }), E.describeVoice(v)));
    }
    if (all.length > list.length || showAll) {
      voices.append(button('chip more', showAll ? 'Show pinned' : `+${all.length - list.length} more`, () => { showAll = !showAll; render(); }));
    }
    voices.querySelector('.active')?.scrollIntoView({ block: 'nearest' });

    const pads = $('pads');
    pads.textContent = '';
    if (!sounds.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = 'No sounds yet. Add some in the Studio.';
      pads.append(p);
    }
    for (const s of sounds) {
      pads.append(button('', s.name, () => E.sendCommand({ type: 'play', id: s.id }), s.name));
    }
  }

  async function studioStatus() {
    try {
      const r = await api.runtime.sendMessage({ type: 'studio-status' });
      return r && r.ok ? r : null;
    } catch (_) {
      return null; // no Studio tab open
    }
  }

  async function renderStudio() {
    const s = await studioStatus();
    $('studioDot').classList.toggle('on', !!(s && s.running));
    $('studioText').textContent = !s ? 'Studio closed' : s.running ? 'Studio live' : 'Studio open';
    $('studioBtn').textContent = s ? 'Go to Studio' : 'Open Studio';
  }

  async function openStudio() {
    let focused = false;
    try {
      const r = await api.runtime.sendMessage({ type: 'focus-studio' });
      focused = !!(r && r.ok);
    } catch (_) { /* not open */ }
    if (!focused) await api.tabs.create({ url: studioUrl });
    window.close();
  }

  async function checkPermission() {
    if (!api.permissions) return;
    const ok = await api.permissions.contains({ origins: ['<all_urls>'] }).catch(() => true);
    $('permNotice').hidden = ok;
  }

  $('enabled').addEventListener('change', (e) => E.updateSettings({ enabled: e.target.checked }));
  $('websiteMode').addEventListener('change', (e) => E.updateSettings({ websiteMode: e.target.checked }));
  $('stopBtn').addEventListener('click', () => E.sendCommand({ type: 'stop' }));
  $('bgSelect').addEventListener('change', (e) => E.updateSettings({ backgroundId: e.target.value }));
  $('muteBtn').addEventListener('click', () => E.updateSettings({ micMuted: !state.settings.micMuted }));
  $('randomBtn').addEventListener('click', () => {
    const all = E.allVoices(state.customVoices).filter((v) => v.id !== state.settings.voiceId);
    E.updateSettings({ voiceId: all[Math.floor(Math.random() * all.length)].id, enabled: true });
  });
  $('studioBtn').addEventListener('click', openStudio);
  $('grantBtn').addEventListener('click', async () => {
    await api.permissions.request({ origins: ['<all_urls>'] }).catch(() => false);
    checkPermission();
  });

  E.store.onChanged(async (changes) => {
    if (changes.settings || changes.customVoices || changes.sounds || changes.customBackgrounds) {
      state = await E.loadState();
      render();
    }
  });

  E.loadState().then((s) => {
    state = s;
    render();
  });
  renderStudio();
  checkPermission();
})();
