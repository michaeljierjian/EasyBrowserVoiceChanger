# Virtual Mic Setup

Your browser can't create a microphone by itself, so you install a small free "virtual cable" once. The voice changer sends your changed voice into it, and every app on your computer can pick it as a microphone.

Jump to: [Windows](#windows) · [macOS](#macos) · [Linux](#linux-pipewire)

## Windows

1. Download [VB-CABLE](https://vb-audio.com/Cable/) (free), unzip it, and run **VBCABLE_Setup_x64** as administrator. Restart your computer.
2. In the voice changer, set **Send to** to **CABLE Input**.
3. In Discord (Settings → Voice & Video → Input Device) or your game, choose **CABLE Output**.

## macOS

1. Download and install [BlackHole 2ch](https://existential.audio/blackhole/) (free).
2. In the voice changer, set **Send to** to **BlackHole 2ch**.
3. In Discord (Settings → Voice & Video → Input Device) or your game, choose **BlackHole 2ch**.

## Linux (PipeWire)

1. Open a terminal and run:
   ```bash
   curl -fsSLO https://raw.githubusercontent.com/michaeljierjian/EasyBrowserVoiceChanger/main/linux/setup-linux.sh
   bash setup-linux.sh install
   ```
2. In the voice changer, set **Send to** to **VoiceChanger (voice output)**.
3. In Discord, OBS, Steam or your game, choose **VoiceChanger Mic**.

When you close the voice changer, your apps keep hearing your normal voice through VoiceChanger Mic. Your changed voice comes back when you press Start.

| Command | What it does |
|---|---|
| `bash setup-linux.sh status` | Check that the virtual devices are there |
| `bash setup-linux.sh fallback off` | Stop passing your normal voice through while the voice changer is closed (`fallback on` to undo) |
| `bash setup-linux.sh spotify` | Send Spotify into the voice changer (see [[Music]]) |
| `bash setup-linux.sh uninstall` | Remove everything |

> **Don't** set the virtual mic as your computer's default microphone or speaker. Only pick it inside the apps where you want the changed voice.
