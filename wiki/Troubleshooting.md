# Troubleshooting

### Discord or my game can't hear me
Make sure the voice changer says **Live** (press Start), **Send to** is your virtual mic, and the app's microphone is the matching one: CABLE Output, BlackHole 2ch or VoiceChanger Mic. If the app was open before you installed the virtual mic, restart it.

### "Send to" doesn't list my virtual mic (Firefox)
Press **Choose…** next to Send to and pick it there. If it's still missing, fully quit Firefox and open it again. Firefox only sees devices that existed when it started. On Linux with Flatpak Firefox, run `flatpak kill org.mozilla.firefox` first.

### Autotune doesn't seem to do anything
Press **Hear what autotune does** under the voice name. You'll hear a voice sliding up and down, then the same voice snapped onto notes. If both sound the same, turn off **Settings → Audio → Smooth pitch shifter**. While you're live, the readout shows how much of your voice it tuned. Your own voice also reaches your ears through your head, which hides the effect, so use **Test my voice** to hear yourself the way your friends do.

### I hear an echo of myself
Turn off **Hear myself**, or use headphones.

### Friends say the effect or autotune is weak, muffled or choppy
**Using Discord? Turn off its voice processing.** In Discord, open **User Settings → Voice & Video**, set **Noise Suppression** to **None**, and turn off **Echo Cancellation** and **Automatic Gain Control**. Otherwise Discord smooths away your autotune, voice effects and music. Other call apps have similar settings.

### My voice sounds choppy or delayed
Close other heavy tabs, and turn off **Noise suppression** in Discord. A small delay (a few hundredths of a second) is normal for pitch effects.

### Website mode does nothing (extension)
Reload the call page after installing the extension, and make sure Website mode is on. On Firefox, open the toolbar popup and click **Allow** if it asks.

### A video won't add to the soundboard
MP4 and WebM work best. Other formats may not be readable by the browser.

### Linux: the virtual devices are missing
Run `bash setup-linux.sh status`. If they're missing, run `bash setup-linux.sh install` again.

### The page looks out of date
It updates itself when a new version comes out. If it ever doesn't, reload the page.
