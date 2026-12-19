#!/usr/bin/env bash
# Fetches the WHY2025 badge BSP and the ESP-IDF patch from sebastius/why2025-tanmatsu at the commit this
# version of CPC was checked against. Only source is fetched; nothing is flashed.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO=https://github.com/sebastius/why2025-tanmatsu.git
COMMIT=aa9f1bde941693aae8cab325317a4843fca67038   # 2026-12-14
DIR="$ROOT/third_party/why2025-tanmatsu"
if [ ! -d "$DIR/.git" ]; then
  mkdir -p "$DIR"
  git -C "$DIR" init -q
  git -C "$DIR" remote add origin "$REPO"
fi
git -C "$DIR" fetch -q --depth 1 origin "$COMMIT"
git -C "$DIR" checkout -q FETCH_HEAD
echo "why2025-tanmatsu at $(git -C "$DIR" rev-parse --short HEAD) in third_party/"

# The Tanmatsu launcher (WHY2025 branch), for its AppFS reference tools (cpc-installer/test/verify_appfs.py).
LREPO=https://github.com/sebastius/tanmatsu-launcher.git
LCOMMIT=60fc4af998676e6193e94292d4cc9ed1c811d76a   # branch why2025, 2026-12-15
LDIR="$ROOT/third_party/tanmatsu-launcher"
if [ ! -d "$LDIR/.git" ]; then
  mkdir -p "$LDIR"
  git -C "$LDIR" init -q
  git -C "$LDIR" remote add origin "$LREPO"
fi
git -C "$LDIR" fetch -q --depth 1 origin "$LCOMMIT"
git -C "$LDIR" checkout -q FETCH_HEAD
echo "tanmatsu-launcher at $(git -C "$LDIR" rev-parse --short HEAD) in third_party/"
