# Music

Play music (like Spotify) into your mic so everyone hears it. Choose the source in the **Music** menu of the voice changer:

- **Chrome, Edge or Brave:** choose **Share a tab…** and pick the Spotify Web Player tab, with "Share tab audio" ticked.
- **Linux:** while Spotify is playing, run `bash setup-linux.sh spotify`, then choose **VoiceChanger Music In**. Undo with `bash setup-linux.sh spotify-off`.
- **Windows (any browser):** install VB-CABLE A+B, set Spotify's output to **CABLE-A Input** (Windows Settings → System → Sound → Volume mixer), then choose **CABLE-A Output**.

**Only for you:** turn off **Send music to the call** (under Music) and the music stops going to the call, but you keep hearing it (with **Hear sounds & music** on). Turn it back on to share it again.

**Not using the voice changer?** On Linux, run `bash setup-linux.sh spotify-off` to send Spotify straight back to your speakers.

**Tips**
- Turn on **Hear sounds & music** to hear it yourself, and use the **Music** slider for volume.
- If the music sounds choppy on the call, turn off noise suppression in Discord.
