/* Easy Browser Voice Changer — toolbar popup: quick voice/soundboard control from any tab. */
(() => {
  'use strict';
  const E = globalThis.EBVC;
  const api = E.ext;
  const $ = (id) => document.getElementById(id);
  const studioUrl = api.runtime.getURL('studio/studio.html');
  let state = { settings: { ...E.DEFAULT_SETTINGS }, customVoices: [], sounds: [] };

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

    const voices = $('voices');
    voices.textContent = '';
    for (const v of E.allVoices(customVoices)) {
      voices.append(button(`chip${v.id === settings.voiceId ? ' active' : ''}`, v.name,
        () => E.updateSettings({ voiceId: v.id, enabled: true }), E.describeVoice(v)));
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
  $('studioBtn').addEventListener('click', openStudio);
  $('grantBtn').addEventListener('click', async () => {
    await api.permissions.request({ origins: ['<all_urls>'] }).catch(() => false);
    checkPermission();
  });

  E.store.onChanged(async (changes) => {
    if (changes.settings || changes.customVoices || changes.sounds) {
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
