// Limits shared by the installer, the packaging script (tools/esp_image.py) and the build script
// (tools/build_badge.sh). cpc-installer/test/release.test.mjs checks that all three use the same numbers.

// The AppFS bootloader maps at most 50 x 64 KB of an app; like the upstream WHY2025 build scripts
// (apps/*/build.sh: "keep it below that"), an image must be smaller than that.
export const MAX_APP_SIZE = 50 * 65536 - 1;  // 3,276,799 bytes
export const ESP32P4_CHIP_ID = 18;

// Flash size of the WHY2025 badge's ESP32-P4 module (16 MB; the partition table ends with locfd at
// 0xC20000 + 0x3E0000 = 0x1000000). Upper bound for every partition and every flash request.
export const FLASH_SIZE = 16 * 1024 * 1024;
