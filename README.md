# Easy Browser Voice Changer

Sooooo, everything is claude, I just wanted a voice changer that was free and easy to use, if you can make it better please just fork it or make your own, I know nothing about code so don't even bother. 

A lightweight voice changer, soundboard and music mixer that lives in your browser.

**▶ Open it now (no install): <https://michaeljierjian.github.io/EasyBrowserVoiceChanger/extension/studio/studio.html>**

The link works in any browser. To use your changed voice in Discord or other apps, set up the free virtual mic once (see [In any app](#in-any-app-virtual-mic)). For automatic voice changing on websites, install the extension (see [Install](#install)).

- **21 built-in voices**: Deep, Demon, Chipmunk, Robot, Alien, Radio, Walkie-talkie, Cave, Ghost, Underwater and more.
- **Make your own voices** with sliders (pitch, tone, robot, metallic, grit, wobble, echo, reverb) and **share them** with friends as a short code or a file.
- **Soundboard**: drag and drop audio **or video** files (a video is converted to audio), or **paste a YouTube link**. Crop each one to just the part you want, rename or remove sounds any time, and play them with a click or a key.
- **Music**: mix Spotify (or anything else) into your mic.
- **Works on any website** (Discord, Meet, Zoom, Teams…) with no setup, and **in any app** (Discord desktop, OBS, games…) through a free virtual mic.
- Works in **Firefox, Chrome, Edge and Brave**. Light and dark themes follow your system.

It's plain JavaScript and the browser's built-in Web Audio engine, with no frameworks, no build step and no dependencies. Nothing is sent anywhere: all audio stays on your computer.

---

## Install

### Firefox

**Quick try (until you restart Firefox):**
1. Download this repo (green **Code** button → **Download ZIP**) and unzip it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and pick `extension/manifest.json`.

**Permanent install:** Firefox only installs extensions signed by Mozilla. Signing is free and automatic for personal ("unlisted") extensions:
1. Create API keys at <https://addons.mozilla.org/developers/addon/api/key/>.
2. Run:
   ```bash
   npx web-ext sign --source-dir extension --channel unlisted --api-key YOUR_KEY --api-secret YOUR_SECRET
   ```
3. Open the `.xpi` it creates (in `web-ext-artifacts/`) with Firefox. You can also send that `.xpi` file to friends.

### Chrome, Edge, Brave
1. Download and unzip this repo.
2. Open `chrome://extensions` (or `edge://extensions` or `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the `extension` folder.

The Studio opens with the setup guide the first time.

---

## Use it

### On websites (no setup)
Turn on **Website mode** (it's on by default) and join a call on Discord, Meet, Zoom or any other site in that browser. Your voice changes automatically. Pick voices and play sounds from the toolbar popup.

### In any app (virtual mic)
Open the **Studio** (toolbar popup → **Open Studio**), press **Start**, and send your voice to a virtual mic that every app can use.

| System | One-time setup | In the Studio, "Send to" | In your apps, microphone |
|---|---|---|---|
| **Linux** (PipeWire) | `bash linux/setup-linux.sh install` | VoiceChanger (voice output) | **VoiceChanger Mic** |
| **Windows** | Install [VB-CABLE](https://vb-audio.com/Cable/) (free) | CABLE Input | **CABLE Output** |
| **macOS** | Install [BlackHole 2ch](https://existential.audio/blackhole/) (free) | BlackHole 2ch | **BlackHole 2ch** |

Keep the Studio tab open while you want your voice changed. Pinning the tab helps.

**Linux: what happens when you close it.** The voice effect runs in the browser, so it stops when you close the page. The Linux setup also installs a tiny background helper, so your apps don't lose your voice: while the voice changer isn't running, your real mic is plugged straight into **VoiceChanger Mic**. Discord keeps hearing your normal voice, and the changed voice comes back as soon as you press **Start** again. Turn it off with `bash linux/setup-linux.sh fallback off` (and back on with `fallback on`).

### Music (Spotify)
- **Linux:** the setup script also creates a **VoiceChanger Music** device. Send Spotify there with `bash linux/setup-linux.sh spotify` (or with pavucontrol), then set **Music** in the Studio to **VoiceChanger Music In**.
- **Chrome, Edge or Brave:** set **Music** to **Share a tab…** and pick the Spotify Web Player tab, with "Share tab audio" ticked.
- **Windows (any browser):** install VB-CABLE A+B and set Spotify's output to **CABLE-A Input** in Windows' Volume mixer. Then set **Music** to **CABLE-A Output**.

Turn on **Hear sounds & music** to hear it yourself. If music sounds choppy on the call, turn off noise suppression in Discord or your call app.

### Soundboard
- **Add:** drop audio files (mp3, wav, ogg, m4a, flac…) or video files (mp4, webm…) anywhere on the Studio page, or click **Add sounds**. Video files are converted to audio.
- **Crop:** each file opens in a trim window first. Drag the two handles on the waveform (or type start and end times) to keep just the part you want, then press **Play** to check it. Saved clips can be up to 60 seconds.
- **From YouTube (extension):** click **From YouTube**, or just paste a YouTube link anywhere on the Studio page. The video opens with a **Record** bar at the bottom: play to where your clip starts, press **Record**, press **Stop** at the end (up to 60 s), and the clip comes back to the Studio's trim window, named after the video. It records the sound as it plays, so a 10-second clip takes 10 seconds, and nothing is downloaded from YouTube. This needs the extension, because a plain website isn't allowed to record another site's sound. If an ad is playing, wait for it to finish first.
- **Rename, trim again or remove:** click **⋯** on a sound, or right-click it. That's also where you set its volume and give it a key.
- Press its key while the Studio tab is focused to play it.
- Sounds 1–8 can also have browser-wide shortcuts. Set them in `about:addons` → ⚙ → **Manage Extension Shortcuts** (Firefox), or `chrome://extensions/shortcuts`.

### Custom voices and sharing
- **New voice** starts from scratch. The ✎ icon on any voice opens it in the editor (built-in voices are saved as a copy).
- Press Start and turn on **Hear myself** to hear your changes live while editing.
- **Copy share code** gives a short `EBVC1:…` code. Friends paste it into **Import / share**.
- **Export my voices** saves all your custom voices as a file you can back up or send.

### Keyboard shortcuts
| Shortcut | Action |
|---|---|
| Alt+Shift+V | Turn the voice effect on/off |
| Alt+Shift+N | Next voice |
| Alt+Shift+S | Stop all sounds |
| (unassigned) | Play soundboard sound 1–8 |

---

## Use without the extension

The Studio also works as a normal web page: **<https://michaeljierjian.github.io/EasyBrowserVoiceChanger/extension/studio/studio.html>**

Send that link to friends. The only thing they need to install is the free virtual mic for their system (see the table above). Website mode, the toolbar popup and the keyboard shortcuts need the extension; everything else works.

(The page is hosted with GitHub Pages: repo **Settings → Pages → Deploy from a branch → `main` / root**.)

---

## How it works

```
mic ─► pitch → robot → metallic → grit → tone → wobble → echo/reverb ─┐
music ────────────────────────────────────────────────────────────────┼─► limiter ─► virtual mic / the website
soundboard ───────────────────────────────────────────────────────────┘
```

- `extension/shared/engine.js` is the audio engine. It uses only native Web Audio nodes (no AudioWorklet or WASM), so it's light on CPU, low-latency, and can run inside any website. Pitch shifting uses two crossfaded, modulated delay lines.
- `extension/content/hook.js` (website mode) runs in the page and swaps the mic a site asks for with the processed stream. `bridge.js` passes settings and sounds to it from the extension.
- `extension/studio/` is the full app. `extension/popup/` is the quick controls.
- `linux/setup-linux.sh` creates the PipeWire virtual devices (a `libpipewire-module-loopback` config in `~/.config/pipewire/pipewire.conf.d/`).

## Development

```bash
npm install
npx playwright install chromium   # browser for the tests (once)
npm test          # Chromium + fake mic: engine, Studio and extension checks (Linux headless: xvfb-run npm test)
npm run lint      # Mozilla's extension linter
npm run firefox   # launch Firefox with the extension loaded
npm run build     # zip for the stores
```

## Troubleshooting

- **Website mode does nothing:** reload the call page after installing, and check that Website mode is on. On Firefox, open the popup. If it asks to "Allow" access to websites, click it.
- **Apps can't hear me:** the Studio must be running (press **Start**) and "Send to" must be your virtual mic. In the app, pick the matching mic (see the table above).
- **I hear an echo of myself:** turn off **Hear myself**.
- **Firefox doesn't list output devices:** press **Choose…** next to "Send to".
- **Linux devices missing:** run `bash linux/setup-linux.sh status`. Remove everything with `bash linux/setup-linux.sh uninstall`.
- **My video won't add:** the browser has to be able to read the video's audio. MP4 and WebM work best. Other formats may not.

## License

MIT
