#!/usr/bin/env bash
# Easy Browser Voice Changer — Linux virtual devices (PipeWire)
#
# Creates two virtual devices that every app can see:
#   VoiceChanger (voice output)  → the Studio sends your changed voice here
#   VoiceChanger Mic             → pick this as the microphone in Discord, OBS, games…
#   VoiceChanger Music           → send Spotify (or anything) here
#   VoiceChanger Music In        → pick this as "Music" in the Studio
#
# Usage: bash setup-linux.sh [install|uninstall|status|temp|spotify|spotify-off]
set -euo pipefail

CONF_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/pipewire/pipewire.conf.d"
CONF_FILE="$CONF_DIR/90-ebvc-virtual-devices.conf"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
warn() { printf '\033[33m%s\033[0m\n' "$*" >&2; }
die() { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

need_pactl() {
  command -v pactl >/dev/null 2>&1 || die "pactl not found. Install it first (Arch/CachyOS: sudo pacman -S libpulse · Debian/Ubuntu: sudo apt install pulseaudio-utils · Fedora: sudo dnf install pulseaudio-utils)."
}

is_pipewire() {
  command -v pactl >/dev/null 2>&1 && pactl info 2>/dev/null | grep -qi 'pipewire'
}

write_conf() {
  mkdir -p "$CONF_DIR"
  cat >"$CONF_FILE" <<'EOF'
# Easy Browser Voice Changer — virtual devices (created by setup-linux.sh).
# Remove with: bash setup-linux.sh uninstall   (or just delete this file and restart PipeWire)
context.modules = [
    {   name = libpipewire-module-loopback
        args = {
            node.description = "VoiceChanger Mic"
            capture.props = {
                node.name        = "ebvc_voice_sink"
                node.description = "VoiceChanger (voice output)"
                media.class      = "Audio/Sink"
                audio.position   = [ FL FR ]
                priority.session = 100
                priority.driver  = 100
            }
            playback.props = {
                node.name        = "ebvc_voice_mic"
                node.description = "VoiceChanger Mic"
                media.class      = "Audio/Source"
                audio.position   = [ FL FR ]
                priority.session = 100
                priority.driver  = 100
            }
        }
    }
    {   name = libpipewire-module-loopback
        args = {
            node.description = "VoiceChanger Music"
            capture.props = {
                node.name        = "ebvc_music_sink"
                node.description = "VoiceChanger Music"
                media.class      = "Audio/Sink"
                audio.position   = [ FL FR ]
                priority.session = 100
                priority.driver  = 100
            }
            playback.props = {
                node.name        = "ebvc_music_in"
                node.description = "VoiceChanger Music In"
                media.class      = "Audio/Source"
                audio.position   = [ FL FR ]
                priority.session = 100
                priority.driver  = 100
            }
        }
    }
]
EOF
}

restart_pipewire() {
  if systemctl --user restart pipewire pipewire-pulse wireplumber 2>/dev/null; then
    sleep 1.5
  else
    warn "Couldn't restart PipeWire automatically. Log out and back in to finish."
  fi
}

cmd_status() {
  need_pactl
  local found=0
  for name in ebvc_voice_sink ebvc_music_sink; do
    if pactl list short sinks | awk '{print $2}' | grep -qx "$name"; then found=$((found + 1)); fi
  done
  for name in ebvc_voice_mic ebvc_music_in; do
    if pactl list short sources | awk '{print $2}' | grep -qx "$name"; then found=$((found + 1)); fi
  done
  if [ "$found" -eq 4 ]; then
    say "✓ Virtual devices are ready:"
    echo "  • VoiceChanger (voice output)  ← set as 'Send to' in the Studio"
    echo "  • VoiceChanger Mic             ← use as the microphone in your apps"
    echo "  • VoiceChanger Music           ← send Spotify here (bash $0 spotify)"
    echo "  • VoiceChanger Music In        ← set as 'Music' in the Studio"
  elif [ "$found" -gt 0 ]; then
    warn "Some virtual devices are missing ($found/4). Try: bash $0 install"
    return 1
  else
    warn "Virtual devices not found. Run: bash $0 install"
    return 1
  fi
}

cmd_install() {
  need_pactl
  is_pipewire || die "PipeWire isn't running. This script needs PipeWire (default on CachyOS, Fedora, Ubuntu 22.10+). On plain PulseAudio, use: bash $0 temp"
  write_conf
  say "Wrote $CONF_FILE"
  say "Restarting PipeWire (your audio will blip for a second)…"
  restart_pipewire
  cmd_status || true
}

cmd_uninstall() {
  rm -f "$CONF_FILE"
  if command -v pactl >/dev/null 2>&1; then
    # Remove any temporary devices too.
    pactl list short modules | awk '/ebvc_/{print $1}' | while read -r id; do pactl unload-module "$id" || true; done
  fi
  restart_pipewire
  say "✓ Virtual devices removed."
}

# Temporary devices via pactl (no restart needed, gone after reboot; also works on plain PulseAudio).
cmd_temp() {
  need_pactl
  pactl load-module module-null-sink sink_name=ebvc_voice_sink 'sink_properties=device.description="VoiceChanger (voice output)"' >/dev/null
  pactl load-module module-remap-source master=ebvc_voice_sink.monitor source_name=ebvc_voice_mic 'source_properties=device.description="VoiceChanger Mic"' >/dev/null
  pactl load-module module-null-sink sink_name=ebvc_music_sink 'sink_properties=device.description="VoiceChanger Music"' >/dev/null
  pactl load-module module-remap-source master=ebvc_music_sink.monitor source_name=ebvc_music_in 'source_properties=device.description="VoiceChanger Music In"' >/dev/null
  say "Temporary devices created (they disappear after a reboot)."
  cmd_status || true
}

spotify_streams() {
  pactl list sink-inputs | awk '
    /^Sink Input #/ { id = substr($3, 2) }
    tolower($0) ~ /application\.(name|process\.binary) = "spotify"/ { print id }' | sort -u
}

cmd_spotify() {
  need_pactl
  local ids
  ids="$(spotify_streams)"
  [ -n "$ids" ] || die "Spotify isn't playing. Start a song in the Spotify app, then run this again."
  for id in $ids; do pactl move-sink-input "$id" ebvc_music_sink; done
  say "✓ Spotify now plays into VoiceChanger Music."
  echo "  In the Studio, set Music to VoiceChanger Music In. Turn on Hear sounds & music to hear it yourself."
  echo "  Undo with: bash $0 spotify-off"
}

cmd_spotify_off() {
  need_pactl
  local ids
  ids="$(spotify_streams)"
  [ -n "$ids" ] || die "Spotify isn't playing."
  for id in $ids; do pactl move-sink-input "$id" @DEFAULT_SINK@; done
  say "✓ Spotify is back on your normal speakers/headphones."
}

case "${1:-install}" in
  install) cmd_install ;;
  uninstall | remove) cmd_uninstall ;;
  status) cmd_status ;;
  temp) cmd_temp ;;
  spotify) cmd_spotify ;;
  spotify-off) cmd_spotify_off ;;
  -h | --help | help)
    sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
    ;;
  *) die "Unknown command: $1 (try: install, uninstall, status, temp, spotify, spotify-off)" ;;
esac
