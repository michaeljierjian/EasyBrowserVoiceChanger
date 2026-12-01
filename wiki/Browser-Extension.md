# Browser Extension (optional)

The [website](https://michaeljierjian.github.io/EasyBrowserVoiceChanger/extension/studio/studio.html) does almost everything. The extension adds:

- **Website mode:** your voice changes automatically on Discord in the browser, Google Meet, Zoom and other sites. No virtual mic is needed for those.
- **[[Sounds from YouTube]]**
- **A toolbar button** to switch voices and play sounds from any tab.
- **Keyboard shortcuts:**

  | Shortcut | Action |
  |---|---|
  | Alt+Shift+V | Turn the voice effect on/off |
  | Alt+Shift+N | Next voice |
  | Alt+Shift+M | Mute / unmute your voice |
  | Alt+Shift+S | Stop all sounds |
  | (choose your own) | Random voice |
  | (choose your own) | Play soundboard sound 1–8 |

  See and change them in the voice changer's **Settings → Shortcuts** (Firefox), or at `chrome://extensions/shortcuts` (Chrome, Edge, Brave).

## Install

**[Download the extension (ZIP)](https://github.com/michaeljierjian/EasyBrowserVoiceChanger/archive/refs/heads/main.zip)** and unzip it.

### Firefox
1. Go to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and choose `extension/manifest.json`.

Firefox removes temporary add-ons when it restarts. To keep it permanently, the extension has to be signed by Mozilla (free):
1. Create API keys at <https://addons.mozilla.org/developers/addon/api/key/>.
2. Run `npx web-ext sign --source-dir extension --channel unlisted --api-key YOUR_KEY --api-secret YOUR_SECRET`.
3. Open the `.xpi` file it creates (in `web-ext-artifacts/`) with Firefox. You can share that file with friends too.

### Chrome, Edge, Brave
1. Go to `chrome://extensions` (or `edge://extensions` or `brave://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.

**Updating:** download the new ZIP, then click **Reload** next to the extension (Firefox: on `about:debugging`).
