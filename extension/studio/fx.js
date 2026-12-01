/*
 * Easy Browser Voice Changer — Studio visual effects (kept separate from the app logic):
 *   • side menu highlight that follows the section you're looking at
 *   • live voice visualizer in the "Now speaking" panel
 *   • ripples when you press a soundboard pad
 * Everything is plain canvas/CSS, pauses when not visible, and respects "less motion".
 */
(() => {
  'use strict';
  const E = globalThis.EBVC;
  const $ = (id) => document.getElementById(id);
  const motionOff = () => document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- side menu follows your scroll ---------- */
  const items = [...document.querySelectorAll('.nav .nav-item[data-sec]')];
  const glow = $('navGlow');
  const topbar = document.querySelector('.topbar');
  let ticking = false;
  let lockedTo = null; // the menu item you clicked, while the page glides there
  let lockTimer = 0;
  const stage = document.querySelector('.stage');

  /** Leave just enough room after the last section that every section can scroll to the top. */
  function fitSpacer() {
    const visible = items.map((it) => document.getElementById(it.dataset.sec)).filter((s) => s && s.offsetParent !== null);
    const last = visible[visible.length - 1];
    if (!last) return;
    const room = window.innerHeight - last.offsetHeight - 90;
    stage.style.paddingBottom = `${Math.max(64, room)}px`;
  }

  function spy() {
    ticking = false;
    topbar.classList.toggle('scrolled', window.scrollY > 4);
    const line = 140;
    let current = items[0];
    for (const it of items) {
      const sec = document.getElementById(it.dataset.sec);
      if (sec && sec.offsetParent !== null && sec.getBoundingClientRect().top - line <= 0) current = it;
    }
    if (lockedTo) current = lockedTo;
    for (const it of items) {
      it.classList.toggle('active', it === current);
      if (it === current) it.setAttribute('aria-current', 'true');
      else it.removeAttribute('aria-current');
    }
    if (glow && current) {
      glow.style.transform = `translateY(${current.offsetTop}px)`;
      glow.style.opacity = '1';
    }
  }
  const onScroll = () => {
    if (lockedTo) { // release the click lock once scrolling has settled
      clearTimeout(lockTimer);
      lockTimer = setTimeout(() => { lockedTo = null; onScroll(); }, 160);
    }
    if (!ticking) { ticking = true; requestAnimationFrame(spy); }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => { fitSpacer(); onScroll(); });
  for (const it of items) {
    it.addEventListener('click', (e) => {
      const sec = document.getElementById(it.dataset.sec);
      if (!sec) return;
      e.preventDefault();
      fitSpacer();
      lockedTo = it;
      clearTimeout(lockTimer);
      lockTimer = setTimeout(() => { lockedTo = null; onScroll(); }, 1200); // in case the page doesn't need to move
      sec.scrollIntoView({ behavior: motionOff() ? 'auto' : 'smooth', block: 'start' });
      history.replaceState(null, '', `#${it.dataset.sec}`);
      spy();
    });
  }
  // Content changes (sounds added, compact view…) change how much room is needed.
  new ResizeObserver(() => { fitSpacer(); onScroll(); }).observe(stage);
  fitSpacer();
  setTimeout(spy, 50);

  /* ---------- ripples on soundboard pads ---------- */
  $('pads').addEventListener('pointerdown', (e) => {
    const hit = e.target.closest('.pad .hit');
    if (!hit || motionOff()) return;
    const pad = hit.closest('.pad');
    const r = pad.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    pad.append(dot);
    const anim = dot.animate([{ transform: 'scale(0)', opacity: 0.9 }, { transform: 'scale(1)', opacity: 0 }], { duration: 650, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
    anim.onfinish = () => dot.remove();
  });

  /* ---------- live visualizer ---------- */
  const canvas = $('viz');
  const hero = $('hero');
  const g = canvas.getContext('2d');
  const BANDS = 56;
  const levels = new Float32Array(BANDS);
  let freq = null;
  let visible = true;
  let raf = 0;
  let colors = null;
  let colorsAt = 0;

  const readColors = () => {
    const cs = getComputedStyle(document.documentElement);
    const hue = getComputedStyle(hero).getPropertyValue('--hue').trim() || '255';
    return { a: cs.getPropertyValue('--accent').trim() || '#8b7cff', b: cs.getPropertyValue('--accent-2').trim() || '#45c3ff', hue };
  };

  function size() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  function frame(t) {
    raf = 0;
    const { w, h } = size();
    if (!colors || t - colorsAt > 1000) { colors = readColors(); colorsAt = t; }
    const live = E.studio && E.studio.live && E.studio.live.running && E.studio.live.engine;
    const still = motionOff();

    // Target levels: real audio when live, a calm "breathing" shape when idle.
    if (live) {
      const an = live.outMeter;
      if (!freq || freq.length !== an.frequencyBinCount) freq = new Uint8Array(an.frequencyBinCount);
      an.getByteFrequencyData(freq);
      const usable = Math.floor(freq.length * 0.55); // voices live in the lower part of the spectrum
      for (let i = 0; i < BANDS; i++) {
        const a = Math.floor(Math.pow(i / BANDS, 1.6) * usable);
        const b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / BANDS, 1.6) * usable));
        let m = 0;
        for (let k = a; k < b; k++) m = Math.max(m, freq[k]);
        const target = Math.pow(m / 255, 1.4);
        levels[i] += (target - levels[i]) * (target > levels[i] ? 0.55 : 0.12);
      }
    } else {
      const s = still ? 0 : t / 1000;
      for (let i = 0; i < BANDS; i++) {
        const x = i / BANDS;
        const target = 0.06 + 0.05 * (Math.sin(x * 9 + s * 1.3) + 1) * (Math.sin(x * 3.1 - s * 0.7) + 1.2) * 0.5;
        levels[i] += (target - levels[i]) * 0.08;
      }
    }

    g.clearRect(0, 0, w, h);
    const left = 0;
    const span = w;
    const gap = 3;
    const bw = Math.max(2, span / BANDS - gap);
    const base = h;
    const maxH = h - 4;
    const grad = g.createLinearGradient(left, 0, w, 0);
    grad.addColorStop(0, colors.a);
    grad.addColorStop(1, colors.b);
    g.save();
    g.globalAlpha = live ? 0.95 : 0.35;
    g.shadowColor = colors.a;
    g.shadowBlur = live ? 12 : 4;
    g.fillStyle = grad;
    for (let i = 0; i < BANDS; i++) {
      const x = left + i * (bw + gap);
      const bh = Math.max(3, levels[i] * maxH);
      const r = Math.min(bw / 2, 4);
      g.beginPath();
      if (g.roundRect) g.roundRect(x, base - bh, bw, bh, [r, r, 1, 1]);
      else g.rect(x, base - bh, bw, bh);
      g.fill();
    }
    g.restore();
    // Soft fade at both ends so the strip melts into the panel.
    g.globalCompositeOperation = 'destination-out';
    for (const [x0, x1] of [[0, w * 0.08], [w, w * 0.92]]) {
      const fade = g.createLinearGradient(x0, 0, x1, 0);
      fade.addColorStop(0, 'rgba(0,0,0,1)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fade;
      g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), h);
    }
    g.globalCompositeOperation = 'source-over';

    if (visible && !document.hidden && !(still && !live)) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); };

  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    kick();
  }).observe(hero);
  document.addEventListener('visibilitychange', kick);
  window.addEventListener('resize', kick);
  // Restart when going live/stopping or when settings (theme, motion) change.
  new MutationObserver(kick).observe($('startBtn'), { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => { colors = null; kick(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-motion'] });
  kick();
})();
