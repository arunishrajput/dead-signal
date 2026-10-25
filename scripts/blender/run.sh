#!/usr/bin/env bash
# Runs a Blender generator headless (ASSETS.md §4, BUILD_PLAN P3.7):
#   scripts/blender/run.sh <script.py> <out.glb> [script args...]
#   scripts/blender/run.sh --version     (prints Blender's version line; exit 3 if missing)
# The script receives `--out <out.glb>` plus the extra args after `--`. Blender is found via
# $BLENDER, then the macOS app, then `blender` on PATH (MANUAL_SETUP M0.3).
set -euo pipefail

blender="${BLENDER:-}"
if [ -z "$blender" ]; then
  if [ -x /Applications/Blender.app/Contents/MacOS/Blender ]; then
    blender=/Applications/Blender.app/Contents/MacOS/Blender
  elif command -v blender >/dev/null 2>&1; then
    blender=blender
  else
    echo "Blender not found: install it (docs/MANUAL_SETUP.md M0.3) or set BLENDER." >&2
    exit 3
  fi
elif ! command -v "$blender" >/dev/null 2>&1; then
  echo "BLENDER=$blender is not an executable." >&2
  exit 3
fi

if [ "${1:-}" = "--version" ]; then
  "$blender" --version | head -n 1
  exit 0
fi
if [ $# -lt 2 ]; then
  echo "usage: scripts/blender/run.sh <script.py> <out.glb> [script args...]" >&2
  exit 2
fi
script="$1"
out="$2"
shift 2

mkdir -p "$(dirname "$out")"
# --factory-startup: no user prefs or add-ons, so every machine builds the same file.
# --python-exit-code 1: a Python exception fails the run instead of exiting 0.
"$blender" --background --factory-startup --python-exit-code 1 --python "$script" -- --out "$out" "$@"
