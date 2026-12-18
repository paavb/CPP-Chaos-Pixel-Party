#!/usr/bin/env bash
# Builds the CPC badge app for the WHY2025 badge.
# Needs ESP-IDF v6.0.2 (IDF_PATH set, or ./esp-idf) with the WHY2025 PSRAM patch applied once:
#   git clone -b v6.0.2 --recursive https://github.com/espressif/esp-idf.git esp-idf
#   ./esp-idf/install.sh esp32p4
#   tools/get_deps.sh && third_party/why2025-tanmatsu/tools/patch_esp_idf.sh "$PWD/esp-idf"
# Output: cpc-badge-app/build/why2025/application.bin (version and revision from release.json)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ -d "$ROOT/third_party/why2025-tanmatsu/components/badge-bsp" ] || "$ROOT/tools/get_deps.sh"
export IDF_PATH=${IDF_PATH:-$ROOT/esp-idf}
# shellcheck disable=SC1091
source "$IDF_PATH/export.sh" > /dev/null
cd "$ROOT/cpc-badge-app"
idf.py -B build/why2025 -DSDKCONFIG=sdkconfig_why2025 \
  -DSDKCONFIG_DEFAULTS="sdkconfigs/general;sdkconfigs/why2025;sdkconfigs/cpc" -DIDF_TARGET=esp32p4 build "$@"
# The AppFS bootloader maps at most 50 x 64 KB of an app: like the upstream WHY2025 build scripts, stay below
# that (the same limit as cpc-installer/js/limits.js and tools/esp_image.py).
size=$(stat -c %s build/why2025/application.bin 2>/dev/null || stat -f %z build/why2025/application.bin)
if [ "$size" -ge $((50 * 65536)) ]; then
  echo "application.bin is $size bytes: too big for the AppFS bootloader (must be below $((50 * 65536)))." >&2
  exit 1
fi
# Complete, undamaged ESP32-P4 image, built with the version in release.json
python3 "$ROOT/tools/esp_image.py" build/why2025/application.bin
want=$(python3 "$ROOT/tools/release.py" show | cut -d' ' -f1)
got=$(python3 -c 'import sys; d=open(sys.argv[1],"rb").read(); print(d[48:80].split(b"\0")[0].decode())' build/why2025/application.bin)
if [ "$got" != "$want" ]; then
  echo "application.bin says version '$got', release.json says '$want'." >&2
  exit 1
fi
echo "Built cpc-badge-app/build/why2025/application.bin ($size bytes, version $got)"
