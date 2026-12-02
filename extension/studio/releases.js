/*
 * Easy Browser Voice Changer — release notes ("What's new" in the Studio's side menu).
 * Newest first. Pictures live in studio/whatsnew/.
 */
(() => {
  'use strict';
  const E = (globalThis.EBVC = globalThis.EBVC || {});

  E.RELEASES = [
    {
      version: '2.0.7',
      date: '2026-12-02',
      title: 'Smarter voice activity',
      more: [
        '"Only send my voice while I talk" now listens for a voice, not just for loud sounds, like Discord does. Typing, desk taps and knocks no longer open your mic, even loud ones.',
        'It hears the start of your words too: a tiny look-ahead (60 ms) means the first sound of a word isn\'t cut off.',
        'It runs on the audio thread, so it keeps working even when the voice changer tab is in the background.',
      ],
    },
    {
      version: '2.0.6',
      date: '2026-12-02',
      title: 'Only send my voice while I talk',
      more: [
        'New in Mix: "Only send my voice while I talk". Like Discord\'s voice activity, your mic stays silent until you speak, so typing, fans and breathing aren\'t heard, and it works with every voice effect.',
        'Automatic mode learns your background noise and opens just above it. Or switch Automatic off and set the sensitivity yourself, with a live meter showing your mic level and where it opens.',
        'Works in website mode (extension) too.',
      ],
    },
    {
      version: '2.0.5',
      date: '2026-12-02',
      title: 'Discord tip',
      more: [
        'When you go live, a tip reminds you to turn off Discord\'s Noise Suppression, Echo Cancellation and Automatic Gain Control, which otherwise smooth away your autotune, voice effects and music. Press "Got it" to hide it.',
      ],
    },
    {
      version: '2.0.4',
      date: '2026-12-02',
      title: 'Autotune for every voice',
      more: [
        'Tune melody now adapts to you. Most people talk in a steady, even pitch, which left almost nothing for autotune to change. Now a steady voice is stretched much more, so it still jumps between several notes.',
        'Cleaner tuned pitch: the autotune follows the shape of each vibration of your voice, so the tuned notes stay steady even with a muffled or quiet mic.',
        'Record now starts on "My microphone with the current voice effect", so recording a test of your autotuned voice just works.',
        'The autotune readout shows how far off a note you really were.',
      ],
    },
    {
      version: '2.0.3',
      date: '2026-12-02',
      title: 'Very noticeable autotune',
      more: [
        'New "Tune melody" setting in the voice editor: it stretches the natural ups and downs of your voice before snapping to notes, so even normal talking turns into big, sing-song jumps between notes.',
        'Hard Tune and Robo Singer use it at 60%: your voice now moves 2.5 to 4 times further than in 2.0.1. Pop Star and Choir use 30%.',
      ],
    },
    {
      version: '2.0.2',
      date: '2026-12-02',
      title: 'Download your recordings',
      more: [
        'Download any recording you make: press Download in the trim window to save the part you kept as a WAV file.',
        'Download any soundboard sound too: hover over it, click Edit, then Download.',
      ],
    },
    {
      version: '2.0.1',
      date: '2026-12-02',
      title: 'Autotune you can actually hear',
      more: [
        'Hard Tune now snaps to a 5-note (pentatonic) scale at full strength, so your voice jumps between notes about 2.5 times further than before. That\'s the obvious, robotic autotune sound, even when you\'re just talking.',
        'Pop Star is tuned harder (95%), and Choir and Robo Singer snap to scales too.',
        'New "Pentatonic" choice for Tune scale in the voice editor. Fewer notes mean bigger jumps: Pentatonic is the strongest, Major and Minor are in between, and Chromatic is the most subtle.',
        'Full-strength autotune switches notes a little sooner, for the classic warble between notes.',
        'Autotune settings now apply from the very first sound, including in "Hear what autotune does".',
      ],
    },
    {
      version: '2.0.0',
      date: '2026-12-02',
      title: 'The Ultimate Update',
      intro: 'A brand-new look, real studio-style autotune, a full music player, your own backgrounds and pictures, a voice library and a much more powerful soundboard. The biggest update yet.',
      highlights: [
        {
          title: 'A brand-new look',
          text: 'A sleek dark design with smooth animations, a side menu that follows you as you scroll, a "Now speaking" panel with big Start, Mute and Test buttons, and a live visualizer of your voice. Prefer light? Pick Light or Match my system in Settings → Appearance. Compact view shrinks it to the essentials for a small window next to a game.',
          img: '2.0.0-studio.webp',
        },
        {
          title: 'Music player',
          text: 'Add your own songs and play them like a real music player: play and pause, previous and next, skip back or forward 10 seconds (hold to keep going), click anywhere on the waveform to jump there, change the speed, shuffle and repeat. You always hear the music; while the voice changer is on, your friends hear it too. Your keyboard\'s media keys work as well.',
          img: '2.0.0-player.webp',
        },
        {
          title: 'Real autotune',
          text: 'Autotune now rebuilds your voice one vibration at a time, right on the note, the way studio pitch correctors do. Your voice keeps its own tone and comes out perfectly on pitch, with the classic jump between notes. Try Hard Tune, Pop Star, Choir or Robo Singer, press "Hear what autotune does" to hear an example, and watch the live readout show the note you sang and the note it snaps to.',
          img: '2.0.0-autotune.webp',
        },
        {
          title: 'Backgrounds, including your own',
          text: 'Make it sound like you\'re somewhere else: rain, a thunderstorm, wind, ocean waves, radio static, café chatter, a spaceship, a campfire or underwater. New: pick Your own… to loop any sound you like under your voice.',
          img: '2.0.0-backgrounds.webp',
        },
        {
          title: 'Your own background picture',
          text: 'Put any picture behind the voice changer in Settings → Appearance, then dim and blur it until it looks just right. It works with the dark, light and system themes.',
          img: '2.0.0-picture.webp',
        },
      ],
      more: [
        'Voice library with search and categories. Pin your favourite voices to the home screen.',
        '9 new voices (32 in total): Zombie, Ogre, Elf, Dizzy, Cyborg, Old Radio, Bathroom, Choir and Robo Singer.',
        'Soundboard: choose how each sound plays (restart, play over itself, or press again to stop), loop sounds, play sounds only you can hear, sort by category and search.',
        'Record sounds with your mic, and a free starter library of sounds to get going.',
        'Mute mic button and shortcut, "Test my voice" (hear yourself the way friends do), a random voice button and a hold-for-effect key.',
        'Music: "Send music to the call" (switch it off to keep listening on your own), "Lower music while I talk", and music and backgrounds sit at a comfortable level under your voice.',
        'Smoother pitch voices with no added choppiness.',
        'The toolbar popup now has pinned voices, mute, random voice and a background picker.',
        'This What\'s new page.',
      ],
    },
    {
      version: '1.5.0',
      date: '2026-12-01',
      title: 'Autotune',
      more: ['Autotune: snap your voice to the nearest note, with a key and scale to match a song.', 'Hard Tune and Pop Star voices.'],
    },
    {
      version: '1.4.0',
      date: '2026-12-01',
      title: 'Settings and shortcuts',
      more: ['A Settings window with keyboard shortcuts, audio options and backup/restore.', 'A link to the project on GitHub.'],
    },
    {
      version: '1.3.0',
      date: '2026-12-01',
      title: 'How to use',
      more: ['A "How to use" page with setup steps for every system on one page, which shows where you are as you scroll.'],
    },
    {
      version: '1.2.0',
      date: '2026-12-01',
      title: 'Sounds from YouTube',
      more: ['Add soundboard sounds straight from YouTube links (extension).', 'Link previews when you share the site in Discord and other apps.'],
    },
    {
      version: '1.1.0',
      date: '2026-12-01',
      title: 'Trim your sounds',
      more: ['Trim each sound before it\'s saved, and add sounds from video files.', 'Easier rename and remove.', 'The hosted Studio updates itself.', 'A Linux virtual mic fallback.'],
    },
    {
      version: '1.0.0',
      date: '2026-12-01',
      title: 'First release',
      more: ['Voice changer, soundboard and music mixer that runs in your browser: works on websites through the extension, and in any app through a virtual mic.'],
    },
  ];

  /* ---------- the What's new window ---------- */
  const $ = (id) => document.getElementById(id);
  if (!$('newsDlg')) return;
  const latest = E.RELEASES[0].version;
  const fmtDate = (d) => {
    try { return new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }); } catch (_) { return d; }
  };
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function render() {
    const body = $('newsBody');
    if (body.childElementCount) return;
    E.RELEASES.forEach((r, i) => {
      const sec = make('section', `release${i === 0 ? ' latest' : ''}`);
      const head = make('div', 'release-head');
      head.append(make('span', 'release-ver', `v${r.version}`), make('h3', 'release-title', r.title), make('span', 'release-date', fmtDate(r.date)));
      sec.append(head);
      if (r.intro) sec.append(make('p', 'release-intro', r.intro));
      for (const h of r.highlights || []) {
        const card = make('article', 'release-card');
        if (h.img) {
          const img = document.createElement('img');
          img.src = `whatsnew/${h.img}`;
          img.alt = h.title;
          img.loading = 'lazy';
          img.decoding = 'async';
          img.addEventListener('click', () => zoom(img.src, h.title));
          card.append(img);
        }
        const txt = make('div', 'release-card-text');
        txt.append(make('h4', null, h.title), make('p', null, h.text));
        card.append(txt);
        sec.append(card);
      }
      if (r.more && r.more.length) {
        if (r.highlights) sec.append(make('h4', 'release-more-title', 'Also new'));
        const ul = make('ul', 'release-more');
        for (const t of r.more) ul.append(make('li', null, t));
        sec.append(ul);
      }
      body.append(sec);
    });
  }

  function zoom(src, title) {
    const z = $('newsZoom');
    z.querySelector('img').src = src;
    z.querySelector('img').alt = title;
    z.hidden = false;
    z.focus();
  }

  async function open() {
    render();
    $('newsDlg').showModal();
    $('newsBody').scrollTop = 0;
    $('newsBadge').hidden = true;
    const s = E.studio && E.studio.settings ? E.studio.settings() : null;
    if (s && s.lastSeenRelease !== latest && E.updateSettings) await E.updateSettings({ lastSeenRelease: latest }).catch(() => {});
  }

  /** Show "New" on the menu item until you've seen this version's notes. */
  function refreshBadge() {
    const s = E.studio && E.studio.settings ? E.studio.settings() : null;
    $('newsBadge').hidden = !s || s.lastSeenRelease === latest;
  }

  $('newsBtn').addEventListener('click', open);
  const verLink = $('versionNews');
  if (verLink) verLink.addEventListener('click', (e) => { e.preventDefault(); if ($('settingsDlg').open) $('settingsDlg').close(); open(); });
  $('newsZoom').addEventListener('click', () => { $('newsZoom').hidden = true; });
  $('newsZoom').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); $('newsZoom').hidden = true; } });
  E.openNews = open;
  E.refreshNewsBadge = refreshBadge;
  if (location.hash === '#whats-new') setTimeout(open, 300);
})();
