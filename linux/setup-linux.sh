#!/usr/bin/env bash
# Easy Browser Voice Changer — Linux virtual devices (PipeWire)
#
# Creates two virtual devices that every app can see:
#   VoiceChanger (voice output)  → the Studio sends your changed voice here
#   VoiceChanger Mic             → pick this as the microphone in Discord, OBS, games…
#   VoiceChanger Music           → send Spotify (or anything) here
#   VoiceChanger Music In        → pick this as "Music" in the Studio
#
# It also installs a tiny background helper (a systemd user service): whenever the
# voice changer isn't running, your real mic is plugged straight into VoiceChanger Mic,
# so your apps still hear you (normal voice) after you close the voice changer.
#
# Usage: bash setup-linux.sh [install|uninstall|status|temp|spotify|spotify-off|fallback on|fallback off]
set -euo pipefail
export LC_ALL=C # we read pactl's output, so keep it in English

CONF_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/pipewire/pipewire.conf.d"
CONF_FILE="$CONF_DIR/90-ebvc-virtual-devices.conf"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/ebvc"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT="ebvc-mic-fallback.service"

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
    if systemctl --user is-active --quiet "$UNIT" 2>/dev/null; then
      echo "  • Normal-mic fallback: on      (your real mic feeds VoiceChanger Mic while the voice changer is closed)"
    else
      echo "  • Normal-mic fallback: off     (turn on with: bash $0 fallback on)"
    fi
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
  fallback_on || warn "Couldn't set up the normal-mic fallback (needs systemd). Everything else works."
  cmd_status || true
}

cmd_uninstall() {
  fallback_off >/dev/null 2>&1 || true
  rm -f "${APP_DIR:?}/setup-linux.sh"
  rmdir "${APP_DIR:?}" 2>/dev/null || true
  rm -f "${CONF_FILE:?}"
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

# ---------- normal-mic fallback ----------
# While nothing (i.e. the voice changer) is playing into VoiceChanger (voice output),
# a loopback carries your real mic into it, so VoiceChanger Mic never goes silent.

fallback_modules() {
  pactl list short modules 2>/dev/null | awk '/ebvc_fallback/ { print $1 }' || true
}

# Is anything other than our own fallback actively playing into the voice sink?
voice_changer_running() {
  local sink owners
  sink="$(pactl list short sinks 2>/dev/null | awk '$2 == "ebvc_voice_sink" { print $1 }' || true)"
  [ -n "$sink" ] || return 1
  owners=" $(fallback_modules | tr '\n' ' ') "
  pactl list sink-inputs 2>/dev/null | awk -v sink="$sink" -v owners="$owners" '
    function done_block() { if (s == sink && corked == "no" && !ours) found = 1 }
    /^Sink Input #/ { done_block(); s = ""; corked = ""; ours = 0 }
    /^[ \t]+Sink: / { s = $2 }
    /^[ \t]+Corked: / { corked = $2 }
    /^[ \t]+Owner Module: / { if (index(owners, " " $3 " ")) ours = 1 }
    /ebvc_fallback/ { ours = 1 }
    END { done_block(); exit found ? 0 : 1 }'
}

# The real microphone: the default input, unless that's one of ours or a monitor.
real_source() {
  local def
  def="$(pactl get-default-source 2>/dev/null || true)"
  case "$def" in
    "" | ebvc_* | *.monitor) pactl list short sources 2>/dev/null | awk '$2 !~ /^ebvc_|\.monitor$/ { print $2; exit }' || true ;;
    *) echo "$def" ;;
  esac
}

fallback_update() {
  local mods src m
  mods="$(fallback_modules)"
  if voice_changer_running; then
    for m in $mods; do pactl unload-module "$m" 2>/dev/null || true; done
    return 0
  fi
  src="$(real_source)"
  if [ -n "$mods" ]; then
    # Already linked to the right mic? Then nothing to do.
    if pactl list short modules 2>/dev/null | grep 'ebvc_fallback' | grep -qF "source=$src "; then return 0; fi
    for m in $mods; do pactl unload-module "$m" 2>/dev/null || true; done
  fi
  [ -n "$src" ] || return 0
  pactl load-module module-loopback "source=$src" sink=ebvc_voice_sink latency_msec=30 \
    source_dont_move=true sink_dont_move=true \
    sink_input_properties=media.name=ebvc_fallback source_output_properties=media.name=ebvc_fallback >/dev/null 2>&1 || true
}

# Runs in the background (systemd user service). Reacts to audio changes instantly.
cmd_watch() {
  need_pactl
  trap 'for m in $(fallback_modules); do pactl unload-module "$m" 2>/dev/null || true; done' EXIT
  trap 'exit 0' INT TERM
  { echo start; pactl subscribe; } | while read -r line; do
    case "$line" in
      start | *sink-input* | *"on source "* | *"on server"*)
        while read -r -t 0.3 _; do :; done # let a burst of events settle
        fallback_update
        ;;
    esac
  done
}

fallback_on() {
  command -v systemctl >/dev/null 2>&1 || return 1
  local self
  self="$(readlink -f "$0")"
  mkdir -p "$APP_DIR" "$UNIT_DIR"
  [ "$self" = "$APP_DIR/setup-linux.sh" ] || cp -f "$self" "$APP_DIR/setup-linux.sh"
  cat >"$UNIT_DIR/$UNIT" <<EOF
[Unit]
Description=Easy Browser Voice Changer: keep VoiceChanger Mic working (real mic) while the voice changer is closed
After=pipewire-pulse.service wireplumber.service
Wants=pipewire-pulse.service

[Service]
ExecStart=/usr/bin/env bash "$APP_DIR/setup-linux.sh" watch
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable "$UNIT" >/dev/null 2>&1
  systemctl --user restart "$UNIT"
  say "✓ Normal-mic fallback is on: closing the voice changer no longer leaves VoiceChanger Mic silent."
}

fallback_off() {
  if command -v systemctl >/dev/null 2>&1; then
    systemctl --user disable --now "$UNIT" >/dev/null 2>&1 || true
    rm -f "${UNIT_DIR:?}/${UNIT:?}"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
  fi
  if command -v pactl >/dev/null 2>&1; then
    for m in $(fallback_modules); do pactl unload-module "$m" 2>/dev/null || true; done
  fi
  say "✓ Normal-mic fallback is off: VoiceChanger Mic is silent while the voice changer is closed."
}

cmd_fallback() {
  case "${1:-}" in
    on) need_pactl; fallback_on || die "This needs systemd (systemctl --user)." ;;
    off) fallback_off ;;
    *) die "Use: bash $0 fallback on   or   bash $0 fallback off" ;;
  esac
}

case "${1:-install}" in
  install) cmd_install ;;
  uninstall | remove) cmd_uninstall ;;
  status) cmd_status ;;
  temp) cmd_temp ;;
  spotify) cmd_spotify ;;
  spotify-off) cmd_spotify_off ;;
  fallback) cmd_fallback "${2:-}" ;;
  watch) cmd_watch ;;
  -h | --help | help)
    sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
    ;;
  *) die "Unknown command: $1 (try: install, uninstall, status, temp, spotify, spotify-off, fallback on|off)" ;;
esac
