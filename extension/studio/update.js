/*
 * Easy Browser Voice Changer — keeps the hosted Studio up to date.
 * GitHub Pages lets browsers reuse saved copies of the site for ~10 minutes, so after an
 * update a visitor could get the old version. This asks GitHub for the live version
 * (skipping the saved copy) and reloads once if this page is out of date. If you're live
 * at that moment, it offers a Reload button instead of cutting off your voice.
 * Not needed in the extension (its files update with the extension itself).
 */
(() => {
  'use strict';
  if (!/^https?:$/.test(location.protocol)) return;
  const meta = document.querySelector('meta[name="ebvc-version"]');
  const mine = meta && meta.content;
  const KEY = 'ebvc-refreshed-to';

  function offerReload(version) {
    if (document.getElementById('updateBanner')) return;
    const bar = document.createElement('div');
    bar.id = 'updateBanner';
    bar.className = 'update-banner';
    const text = document.createElement('span');
    text.textContent = `A new version (${version}) is ready. Reload when you're done talking.`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn sm primary';
    btn.textContent = 'Reload';
    btn.addEventListener('click', () => location.reload());
    bar.append(text, btn);
    document.body.append(bar);
  }

  async function check() {
    try {
      const res = await fetch('../manifest.json', { cache: 'no-store' });
      if (!res.ok) return;
      const { version } = await res.json();
      if (!version || version === mine) return;
      // Refresh this page in the browser's cache so the reload gets the new one.
      await fetch(location.href.split('#')[0], { cache: 'reload' }).catch(() => {});
      const live = window.EBVC && window.EBVC.studio && window.EBVC.studio.live;
      if (live && live.running) return offerReload(version);
      if (sessionStorage.getItem(KEY) === version) return offerReload(version); // already tried once: don't loop
      sessionStorage.setItem(KEY, version);
      location.reload();
    } catch (_) {
      /* offline: keep the saved copy */
    }
  }

  check();
  // A tab left open for days still notices updates.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
})();
