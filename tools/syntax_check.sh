#!/usr/bin/env bash
# Checks the badge sources without a full ESP-IDF install: compiles each file with the host gcc
# (-fsyntax-only -Wall -Wextra) against the real headers of ESP-IDF v6.0.2, its NimBLE submodule,
# ESP-Hosted 2.12.3, badge-bsp (WHY2025) and tanmatsu-wifi. Catches wrong API names, signatures and fields;
# it does not link, and tools/syntax/sdkconfig.h is a hand-written subset of the real configuration.
# Also enforces the stack-frame limit of 2048 bytes per function (CPP 0.2.1, see cpc-core/Makefile).
# The headers are fetched once into third_party/ (sparse: about 100 MB).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TP="$ROOT/third_party"
[ -d "$TP/why2025-tanmatsu/components/badge-bsp" ] || "$ROOT/tools/get_deps.sh"
if [ ! -d "$TP/esp-idf/components" ]; then
  git clone -q --depth 1 --branch v6.0.2 --filter=blob:none --no-checkout https://github.com/espressif/esp-idf.git "$TP/esp-idf"
  git -C "$TP/esp-idf" sparse-checkout init --no-cone
  printf '%s\n' '/components/**/include/' '/components/**/platform_include/' '/components/**/interface/' \
    '/components/bt/host/nimble/port/' '/components/bt/host/nimble/esp-hci/' '/components/freertos/' \
    '/components/soc/esp32p4/' '/components/hal/esp32p4/' '/components/esp_rom/esp32p4/' \
    '/components/esp_hw_support/port/esp32p4/' > "$TP/esp-idf/.git/info/sparse-checkout"
  git -C "$TP/esp-idf" checkout -q
fi
NIM="$TP/esp-idf/components/bt/host/nimble"
if [ ! -f "$NIM/nimble/nimble/host/include/host/ble_hs.h" ]; then
  sha=$(git -C "$TP/esp-idf" ls-tree HEAD components/bt/host/nimble/nimble | awk '{print $3}')
  rm -rf "$NIM/nimble" && mkdir -p "$NIM/nimble"
  git -C "$NIM/nimble" init -q && git -C "$NIM/nimble" remote add origin https://github.com/espressif/esp-nimble.git
  git -C "$NIM/nimble" fetch -q --depth 1 origin "$sha" && git -C "$NIM/nimble" checkout -q FETCH_HEAD
fi
[ -d "$TP/tanmatsu-wifi" ] || git clone -q --depth 1 https://github.com/Nicolai-Electronics/esp32-component-tanmatsu-wifi "$TP/tanmatsu-wifi"

IDF="$TP/esp-idf/components"
REF="$TP/why2025-tanmatsu"
SYS=(
 "$NIM/port/include"
 "$NIM/nimble/nimble/include"
 "$NIM/nimble/nimble/host/include"
 "$NIM/nimble/nimble/host/util/include"
 "$NIM/nimble/nimble/host/services/gap/include"
 "$NIM/nimble/nimble/host/services/gatt/include"
 "$NIM/nimble/porting/nimble/include"
 "$NIM/nimble/porting/npl/freertos/include"
 "$NIM/esp-hci/include"
 "$NIM/nimble/nimble/transport/include"
 "$NIM/nimble/nimble/host/store/config/include"
 "$IDF/bt/common/osi/include"
 "$IDF/bt/porting/include"
 "$IDF/freertos/FreeRTOS-Kernel/include"
 "$IDF/freertos/FreeRTOS-Kernel/portable/riscv/include"
 "$IDF/freertos/FreeRTOS-Kernel/portable/riscv/include/freertos"
 "$IDF/freertos/config/include"
 "$IDF/freertos/config/include/freertos"
 "$IDF/freertos/config/riscv/include"
 "$IDF/freertos/esp_additions/include"
 "$IDF/freertos/esp_additions/include/freertos"
 "$IDF/soc/esp32p4/include"
 "$IDF/soc/esp32p4/register/hw_ver1"
 "$IDF/hal/esp32p4/include"
 "$IDF/esp_rom/esp32p4/include"
 "$IDF/esp_rom/esp32p4"
 "$IDF/esp_hw_support/port/esp32p4/include"
 "$IDF/esp_hw_support/include/soc"
 "$REF/components/badge-bsp"
 "$REF/c6-hosted/fork/host"
 "$REF/c6-hosted/fork/host/api/include"
 "$REF/c6-hosted/fork/common"
 "$REF/c6-hosted/fork/common/include"
 "$REF/c6-hosted/fork/host/port/esp/freertos/include"
 "$REF/c6-hosted/fork/host/drivers/transport"
 "$TP/tanmatsu-wifi"
)
INC=(-I"$ROOT/tools/syntax" -I"$ROOT/cpc-badge-app/main" -I"$ROOT/cpc-core/include")
for d in "${SYS[@]}"; do INC+=(-isystem "$d"); done
INC+=(-idirafter "$IDF/esp_libc/platform_include")
while IFS= read -r -d '' d; do INC+=(-idirafter "$d"); done < <(
  find "$IDF" -maxdepth 3 -type d -name include -not -path "*/bt/*" -not -path "*/esp_libc/*" -print0 | sort -z)
rc=0
for f in "$ROOT"/cpc-badge-app/main/*.c "$ROOT"/cpc-core/src/*.c; do
  out=$(gcc -std=gnu17 ${OPT:--O2} -c -o /dev/null -Wall -Wextra -Werror -Werror=frame-larger-than=2048 -Wno-unused-parameter -Wno-missing-field-initializers \
        -D__riscv -D__riscv_xlen=32 -DESP_PLATFORM -DIDF_VER=\"v6.0.2\" \
        -include sdkconfig.h "${INC[@]}" "$f" 2>&1) || true
  if [ -n "$out" ]; then echo "FAIL $(basename "$f")"; echo "$out" | grep -v "^ \|In file included\|^\s*from" | head -20; rc=1
  else echo "ok   $(basename "$f")"; fi
done
exit $rc
