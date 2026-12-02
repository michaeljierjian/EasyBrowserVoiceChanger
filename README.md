# Easy Browser Voice Changer

Sooooo, everything is claude, I just wanted a voice changer that was free and easy to use, if you can make it better please just fork it or make your own, I know nothing about code so don't even bother. 

![Easy Browser Voice Changer: free voice changer, soundboard and music player for Discord and any game you play](social-preview.png)

A free voice changer, soundboard and music player that runs in your browser. Use it in any game you play, in Discord, in calls or in any other app. No account, no sign-up, and your audio never leaves your computer.

### ▶ [Open the voice changer](https://michaeljierjian.github.io/EasyBrowserVoiceChanger/extension/studio/studio.html)  ·  [How to use](https://michaeljierjian.github.io/EasyBrowserVoiceChanger/extension/guide/guide.html)  ·  [What's new](https://github.com/michaeljierjian/EasyBrowserVoiceChanger/releases/latest)

**New in 2.0, the Ultimate Update:** a brand-new look, real studio-style autotune, a music player, your own background sounds and pictures, a voice library and a much more powerful soundboard. [See everything that's new →](https://github.com/michaeljierjian/EasyBrowserVoiceChanger/releases/latest)

![The voice changer: "Now speaking" panel with a live visualizer, voices and soundboard](extension/studio/whatsnew/2.0.0-studio.webp)

| Music player | Real autotune |
|:---:|:---:|
| ![Music player with a waveform you can click to jump around, skip buttons, shuffle and repeat](extension/studio/whatsnew/2.0.0-player.webp) | ![Autotune readout: the note you sang and the note it snaps to](extension/studio/whatsnew/2.0.0-autotune.webp) |
| **Backgrounds (including your own)** | **Your own background picture (dark or light)** |
| ![Background sounds: rain, thunderstorm, wind, ocean and your own](extension/studio/whatsnew/2.0.0-backgrounds.webp) | ![The voice changer with a custom background picture in the dark and light themes](extension/studio/whatsnew/2.0.0-picture.webp) |

---

## Features

- **32 built-in voices**: Deep, Demon, Zombie, Chipmunk, Elf, Robot, Cyborg, Alien, Hard Tune, Choir, Radio, Walkie-talkie, Cave, Ghost, Underwater and more.
- **Real autotune**: rebuilds your voice one vibration at a time, right on the nearest note (the same technique studio pitch correctors use), so it keeps your own tone and sounds properly autotuned. It goes from a natural polish to the hard, robotic pop-star snap. Pick a key and scale, add it to any voice, and optionally add a buzzy **Robot tune** layer. **Tune melody** stretches the ups and downs of your voice into bigger jumps, so the effect is very noticeable even when you talk. Press **Hear what autotune does** to hear an example.
- **Music player**: add your own songs and play them to yourself and your friends with a real player: play/pause, previous/next, skip back or forward 10 seconds (hold to keep going), click anywhere on the waveform to jump there, speed, shuffle, repeat and media keys.
- **Make your own voices** with simple sliders (pitch, tone, robot, metallic, grit, wobble, echo, reverb), and share them with friends as a short code or a file.
- **Voice library**: search and browse voices by category. Pin your favorites to the home screen, jump to a random voice, or give any voice its own key.
- **Soundboard**: add audio files, video files (the sound is kept), YouTube clips, recordings of your mic, or 16 free built-in sounds. Trim each one, sort them into categories, and choose how each plays (start over, play on top, press again to stop, loop, or only you hear it). Loud and quiet sounds are evened out automatically.
- **Backgrounds**: rain, thunderstorm, wind, ocean, radio static, café chatter, spaceship, campfire or underwater ambience under your voice, or loop **your own** sound.
- **Only send my voice while I talk** (voice activity, like Discord's): your mic stays silent until you speak, with automatic or manual sensitivity and a live level meter.
- **Mic controls**: mute button, "hold a key for the voice effect" (push-to-change), and "Test my voice" to hear yourself back.
- **Music**: mix Spotify or any other music into your mic, and have it lower automatically while you talk.
- **Works in any game you play**, plus Discord (app or website), OBS, Zoom, Meet, Teams and anything else that uses a mic.
- **Works in Firefox, Chrome, Edge and Brave** on Linux, Windows and macOS.
- **Sleek and lightweight**: a dark, animated design with a live voice visualizer (light theme, a compact view, and your own background picture too), in plain JavaScript with no frameworks or dependencies.
- **What's new**: see the release notes, with pictures, right in the app.

## Two ways to use it

| | **Website** (just open the link) | **Browser extension** |
|---|:---:|:---:|
| Voices, custom voices, soundboard, music player, backgrounds | ✓ | ✓ |
| Use your changed voice in Discord, games and other apps (with the free virtual mic) | ✓ | ✓ |
| Changes your voice automatically on websites (Discord web, Meet, Zoom…) | | ✓ |
| Add sounds from YouTube links | | ✓ |
| Toolbar button and keyboard shortcuts | | ✓ |

The website is the quickest way to start. Install the extension if you want the extra features.

---

## Quick start

1. **Open the voice changer:** use the [website](https://michaeljierjian.github.io/EasyBrowserVoiceChanger/extension/studio/studio.html), or [install the extension](#install-the-extension) and click its toolbar button → **Open Studio**.
2. **Set up the virtual mic once** (see below). It's free and takes a minute. This is what lets Discord and other apps hear your changed voice.
3. **Press Start**, allow the microphone, and set **Send to** to your virtual mic.
4. **Pick a voice.**
5. **In Discord (or any app), choose the virtual mic as your microphone.**
6. **Using Discord? Turn off its voice processing.** In Discord, open **User Settings → Voice & Video**, set **Noise Suppression** to **None**, and turn off **Echo Cancellation** and **Automatic Gain Control**. Otherwise Discord smooths away your autotune, voice effects and music. Other call apps have similar settings.

Keep the voice changer tab open while you want your voice changed. Pinning the tab helps.

### Set up the virtual mic

| System | One-time setup | In the voice changer, "Send to" | In your apps, microphone |
|---|---|---|---|
| **Windows** | Install [VB-CABLE](https://vb-audio.com/Cable/) (free), then restart | CABLE Input | **CABLE Output** |
| **macOS** | Install [BlackHole 2ch](https://existential.audio/blackhole/) (free) | BlackHole 2ch | **BlackHole 2ch** |
| **Linux** (PipeWire) | Run the setup script (below) | VoiceChanger (voice output) | **VoiceChanger Mic** |

**Linux setup script:**
```bash
curl -fsSLO https://raw.githubusercontent.com/michaeljierjian/EasyBrowserVoiceChanger/main/linux/setup-linux.sh
bash setup-linux.sh install
```
It also creates a **VoiceChanger Music** device for Spotify, and a tiny background helper: while the voice changer is closed, your real mic is passed straight into **VoiceChanger Mic**, so your apps still hear your normal voice. Turn the helper off with `bash setup-linux.sh fallback off`. Remove everything with `bash setup-linux.sh uninstall`.

### Only using websites? (extension)
With the extension installed and **Website mode** on (the default), your voice changes automatically on Discord web, Meet, Zoom and other sites in that browser. No virtual mic is needed. Pick voices and play sounds from the toolbar button.

---

## Install the extension

### Firefox
**To try it** (removed when Firefox restarts):
1. Download this project (green **Code** button → **Download ZIP**) and unzip it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and choose `extension/manifest.json`.

**To keep it permanently:** Firefox only keeps extensions signed by Mozilla. Signing is free:
1. Create API keys at <https://addons.mozilla.org/developers/addon/api/key/>.
2. Run:
   ```bash
   npx web-ext sign --source-dir extension --channel unlisted --api-key YOUR_KEY --api-secret YOUR_SECRET
   ```
3. Open the `.xpi` file it creates (in `web-ext-artifacts/`) with Firefox. You can share that file with friends too.

### Chrome, Edge, Brave
1. Download this project (green **Code** button → **Download ZIP**) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions` or `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.

The voice changer opens with a setup guide the first time.

---

## Using it

### Voices
- Your **home screen** shows your pinned voices. Open the **Voice library** to search and browse every voice by category, and click the pin to add or remove it from your home screen. Voices you make are pinned automatically.
- **Random** switches to a random voice (also Shift+R).
- Give any voice its own key in **Settings → Shortcuts → Voice keys**.

### Mic, test and backgrounds
- **Mute mic** silences your voice while sounds, music and the background keep playing (also Shift+M, or the toolbar popup).
- **Test my voice** records 4 seconds of your changed voice and plays it back to you, so you can hear it without headphones.
- **Hold for voice effect** (Settings → Shortcuts): when set, the effect is only on while you hold that key.
- **Background** plays an ambience quietly under your voice (everyone hears it), with its own volume. Pick **Your own…** to loop any sound file you like (big files become a 3-minute loop). Hover over it to remove it.
- **Lower music while I talk** turns the music down whenever you speak.
- **Only send my voice while I talk** (in Mix) keeps your mic silent until it hears your voice, like Discord's voice activity. It listens for an actual voice (not just loud sounds), so typing, desk taps, fans and breathing don't open it, and a tiny look-ahead (60 ms) keeps the start of your words. **Automatic** learns your background noise; switch it off to set **Sensitivity** yourself. The meter shows your mic level, and the marker is where your voice starts being sent. Use this instead of Discord's noise suppression.

### Soundboard
- **Free sounds:** 16 classic sounds made for this app (air horn, ba-dum-tss, sad trombone, buzzer, drum roll, applause, crickets…). Preview and add any or all.
- **Record:** record your mic (with or without the voice effect), then trim it. Press **Download** in the trim window to save it as a WAV file.
- **Per-sound options** (hover → Edit): category, what happens when you press it while it's playing (start over, play another copy on top, or stop it), loop, and who hears it (everyone, or only you).
- **Categories and search** appear above the soundboard once you have a few sounds.
- **Even out sound volumes** (Settings → Audio, on by default) plays every sound at about the same loudness.
- **Add sounds:** drag audio files (mp3, wav, ogg, m4a, flac…) or video files (mp4, webm…) onto the page, or click **Add sounds**.
- **Trim:** every new sound opens in a trim window. Drag the handles on the waveform (or type start and end times) to keep just the part you want, and press **Play** to check it. Clips can be up to 60 seconds.
- **From YouTube** (extension): click **From YouTube**, or just paste a YouTube link anywhere on the page. The video opens with a **Record** bar. Play to where your clip starts, press **Record**, then press **Stop** at the end. The clip comes back to the trim window, named after the video. It records the sound as it plays, so a 10-second clip takes 10 seconds.
- **Edit or remove:** hover over a sound and click **Edit** (rename, volume, shortcut key, trim, download) or **Remove**.
- **Play:** click a sound, or press its shortcut key while the voice changer tab is focused. **Stop all** (or Esc) stops everything.

### Music player
- Click **Add songs** in the **Music player** section (or drop music files onto it). MP3, WAV, OGG, M4A, FLAC and more work. Songs are kept in this browser.
- **Play/pause**, **previous/next**, **back/forward 10 seconds** (hold the button to keep rewinding or fast-forwarding), click or drag on the **waveform** to jump anywhere (or use the arrow keys on it), plus **speed**, **shuffle**, **repeat** (whole playlist, one song, or off) and **volume**.
- Drag songs in the playlist to reorder them, and hover over a song to remove it. Your keyboard's media keys work too.
- You always hear the songs yourself. While the voice changer is on, they also go into the call: **Mix → Music** sets how loud, **Send music to the call** switches that off, and **Lower music while I talk** turns it down when you speak.
- In website mode (extension), songs play through the voice changer page, not on other websites.

### Music from another app (Spotify)
- **Chrome, Edge or Brave:** set **Music** to **Share a tab…** and pick the Spotify Web Player tab, with "Share tab audio" ticked.
- **Linux:** send Spotify to **VoiceChanger Music** with `bash setup-linux.sh spotify` (or with pavucontrol), then set **Music** to **VoiceChanger Music In**.
- **Windows (any browser):** install VB-CABLE A+B and set Spotify's output to **CABLE-A Input** in Windows' Volume mixer. Then set **Music** to **CABLE-A Output**.

Turn on **Hear sounds & music** to hear it yourself, and turn off **Send music to the call** to keep listening without your friends hearing it. If the music sounds choppy on the call, turn off noise suppression in Discord or your call app.

### Custom voices and sharing
- **Autotune:** try the **Hard Tune** or **Pop Star** voices, or add autotune to any voice in the editor. **Autotune** sets the strength (100% = instant, robotic snap; lower = more natural). **Tune key** and **Tune scale** pick which notes it snaps to. Scales with fewer notes make bigger jumps, so the effect is easier to hear: **Pentatonic** (5 notes, used by Hard Tune) is the strongest, **Major** and **Minor** (7 notes, Pop Star uses Major) are in between, and **Chromatic** (all 12) is the most subtle. It sounds best when you sing or hum. If autotune or pitch voices don't work in your browser, turn off **Settings → Audio → Smooth pitch shifter** to use the basic version.
- **New voice** starts from scratch. Hover over any voice and click ✎ to edit it (built-in voices are saved as a copy).
- Press **Start** and turn on **Hear myself** to hear your changes live while you edit.
- **Copy share code** gives you a short `EBVC1:…` code. Your friends paste it into **Import / share** to get the same voice.
- **Export my voices** saves all your custom voices as a file you can back up or share.

### Look and feel
- **Settings → Appearance**: Dark, Light or Match my system, animations on or off, and compact view.
- **Background picture**: choose any image to put behind the voice changer, then use **Dim** and **Blur** to keep everything easy to read. It works with every theme and stays in this browser.
- **What's new** (side menu) shows the release notes with pictures. It shows a **New** badge after an update.

### Keyboard shortcuts
See and change every shortcut in **Settings → Shortcuts** (the gear at the top). In the voice changer tab: Shift+V voice effect on/off, Shift+N / Shift+P next/previous voice, Shift+R random voice, Shift+M mute, Esc stop sounds, plus any keys you give your voices and sounds.

Browser-wide shortcuts (extension, work in any tab):
| Shortcut | Action |
|---|---|
| Alt+Shift+V | Turn the voice effect on/off |
| Alt+Shift+N | Next voice |
| Alt+Shift+M | Mute / unmute your voice |
| Alt+Shift+S | Stop all sounds |
| (choose your own) | Random voice |
| (choose your own) | Play soundboard sound 1–8 |

Change them in **Settings → Shortcuts** (Firefox), or at `chrome://extensions/shortcuts` (Chrome, Edge, Brave).

---

## Privacy

Everything runs on your own computer. Your voice, sounds and settings are never uploaded anywhere. There are no accounts, no tracking and no ads.

They're saved in your browser, so use **Settings → Backup** to download a backup or move everything to another computer. (Backups include your voices, sounds, backgrounds and settings. Songs and your background picture are big files, so they stay out of backups.)

## Troubleshooting

- **Friends say the effect or autotune is weak, muffled or choppy:** in Discord's **User Settings → Voice & Video**, set **Noise Suppression** to **None** and turn off **Echo Cancellation** and **Automatic Gain Control** (other call apps have similar settings).
- **Apps can't hear me:** press **Start**, check that **Send to** is your virtual mic, and pick the matching microphone in the app (see the table above). Restart the app if it was open before you installed the virtual mic.
- **"Send to" only shows a few devices (Firefox):** press **Choose…** next to it. If the virtual mic still isn't listed, fully quit and reopen Firefox.
- **I hear an echo of myself:** turn off **Hear myself**.
- **Website mode does nothing:** reload the call page after installing the extension, and make sure Website mode is on. On Firefox, open the toolbar popup and click **Allow** if it asks.
- **Autotune doesn't seem to do anything:** press **Hear what autotune does** under the voice name: you'll hear a sliding voice, then the same voice snapped onto notes. If both sound the same, turn off **Settings → Audio → Smooth pitch shifter**. While you're live, the readout shows how much of your voice it tuned. Your own voice also reaches your ears through your head, which hides the effect, so use **Test my voice** to hear yourself the way your friends do.
- **A video won't add:** MP4 and WebM work best. Other formats may not be readable by the browser.
- **Linux devices are missing:** run `bash setup-linux.sh status`.

---

## Make it your own

This project is free (MIT license). Fork it and change anything you like.

**Host your own copy:** fork the repo, then go to **Settings → Pages → Deploy from a branch → `main` / root**. Your copy will be at `https://<your-username>.github.io/EasyBrowserVoiceChanger/`. Any static host works too (Cloudflare Pages, Netlify, Vercel); there's no build step.

**How it works:**
```
mic ─► autotune/pitch → robot → metallic → grit → tone → wobble → echo/reverb ─┐
music + songs (lowered while you talk) ────────────────────────────────────────┤
soundboard + background ───────────────────────────────────────────────────────┴─► limiter ─► virtual mic / the website
```
- `extension/shared/engine.js` is the audio engine. It uses built-in Web Audio nodes plus a small AudioWorklet (`pitch-worklet.js`: the smooth pitch shifter and the PSOLA autotune), so it's light, low-latency, and can run inside any website.
- `extension/content/hook.js` (website mode) swaps the mic a website asks for with the processed one. `youtube.js` is the YouTube Record bar.
- `extension/studio/` is the main app (`player.js` is the music player, `releases.js` the What's new notes), and `extension/popup/` is the toolbar popup. The same files are served as the website.
- `linux/setup-linux.sh` creates the PipeWire virtual devices and the background helper.

**Development:**
```bash
npm install
npx playwright install chromium   # browser for the tests (once)
npm test                          # automated checks (on a headless Linux box: xvfb-run npm test)
npm run lint                      # Mozilla's extension linter
npm run firefox                   # launch Firefox with the extension loaded
node scripts/set-version.cjs 1.2.3  # bump the version everywhere (makes website visitors get the update right away)
```

## License

MIT
