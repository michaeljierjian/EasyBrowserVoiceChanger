/* Easy Browser Voice Changer — "How to use" page: system tabs and copy buttons. */
(() => {
  'use strict';
  const detectOS = () => {
    const p = `${(navigator.userAgentData && navigator.userAgentData.platform) || ''} ${navigator.platform || ''} ${navigator.userAgent}`;
    if (/linux|x11|cros/i.test(p) && !/android/i.test(p)) return 'linux';
    if (/mac/i.test(p) && !/iphone|ipad/i.test(p)) return 'mac';
    return 'windows';
  };
  const show = (os) => {
    for (const b of document.querySelectorAll('#osTabs button')) {
      b.classList.toggle('active', b.dataset.os === os);
      b.setAttribute('aria-selected', String(b.dataset.os === os));
    }
    for (const s of document.querySelectorAll('.os')) s.classList.toggle('active', s.dataset.os === os);
  };
  for (const b of document.querySelectorAll('#osTabs button')) b.addEventListener('click', () => show(b.dataset.os));
  show(detectOS());

  let timer = 0;
  const toast = (msg) => {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => t.classList.remove('show'), 2200);
  };
  for (const block of document.querySelectorAll('.code')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn copy';
    btn.title = 'Copy';
    btn.setAttribute('aria-label', 'Copy');
    btn.textContent = '⧉';
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(block.querySelector('pre').textContent);
        toast('Copied.');
      } catch (_) {
        toast('Select the text and copy it.');
      }
    });
    block.append(btn);
  }
})();
