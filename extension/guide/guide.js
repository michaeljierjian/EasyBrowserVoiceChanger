/* Easy Browser Voice Changer — "How to use" page: marks your system, adds copy buttons. */
(() => {
  'use strict';
  const detectOS = () => {
    const p = `${(navigator.userAgentData && navigator.userAgentData.platform) || ''} ${navigator.platform || ''} ${navigator.userAgent}`;
    if (/linux|x11|cros/i.test(p) && !/android/i.test(p)) return 'linux';
    if (/mac/i.test(p) && !/iphone|ipad/i.test(p)) return 'mac';
    return 'windows';
  };
  // Everything is on one page; just mark the visitor's own system.
  const mine = document.querySelector(`.os[data-os="${detectOS()}"]`);
  if (mine) mine.classList.add('mine');

  // Highlight the section you're reading (side menu on desktop, "You're on" menu on phones).
  const links = [...document.querySelectorAll('.toc a')];
  const items = links.map((a) => ({ a, target: document.querySelector(a.getAttribute('href')), sub: a.classList.contains('sub') }))
    .filter((x) => x.target);
  const select = document.getElementById('tocSelect');
  for (const it of items) {
    const o = document.createElement('option');
    o.value = it.a.getAttribute('href');
    o.textContent = (it.sub ? '– ' : '') + it.a.textContent;
    select.append(o);
  }
  select.addEventListener('change', () => {
    const t = document.querySelector(select.value);
    if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  let ticking = false;
  let lockedTo = null;
  let lockTimer = 0;
  const doc = document.querySelector('.doc');
  const fitSpacer = () => {
    const last = items[items.length - 1] && items[items.length - 1].target;
    if (!last) return;
    doc.style.paddingBottom = `${Math.max(0, window.innerHeight - last.offsetHeight - 140)}px`;
  };
  const spy = () => {
    ticking = false;
    const line = window.innerWidth <= 900 ? 130 : 100; // just below the sticky header
    let current = items[0];
    for (const it of items) if (it.target.getBoundingClientRect().top - line <= 0) current = it;
    if (lockedTo) current = lockedTo;
    let parent = null;
    if (current.sub) parent = items.slice(0, items.indexOf(current)).reverse().find((it) => !it.sub);
    for (const it of items) {
      it.a.classList.toggle('active', it === current);
      it.a.classList.toggle('parent', it === parent);
      if (it === current) it.a.setAttribute('aria-current', 'location');
      else it.a.removeAttribute('aria-current');
    }
    select.value = current.a.getAttribute('href');
  };
  const onScroll = () => {
    if (lockedTo) {
      clearTimeout(lockTimer);
      lockTimer = setTimeout(() => { lockedTo = null; onScroll(); }, 160);
    }
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(spy);
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => { fitSpacer(); onScroll(); });
  for (const it of items) {
    it.a.addEventListener('click', () => {
      fitSpacer();
      lockedTo = it;
      clearTimeout(lockTimer);
      lockTimer = setTimeout(() => { lockedTo = null; onScroll(); }, 1200);
      spy();
    });
  }
  select.addEventListener('change', () => {
    const it = items.find((x) => x.a.getAttribute('href') === select.value);
    if (it) { lockedTo = it; clearTimeout(lockTimer); lockTimer = setTimeout(() => { lockedTo = null; onScroll(); }, 1200); }
  });
  fitSpacer();
  spy();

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
