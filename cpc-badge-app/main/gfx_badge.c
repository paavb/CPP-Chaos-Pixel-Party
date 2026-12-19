// Badge side of gfx: BSP display init and showing the frame.
// The WHY2025 BSP copies a whole-screen app buffer into its back framebuffer with the PPA (DMA) and swaps at
// the end of a refresh (components/badge-bsp/targets/why2025/badge_bsp_display.c, bsp_display_blit), so the
// CPU cache is written back first.
//
// Rotation (CPP 0.3.0). The panel is mounted a quarter turn from upright: bsp_display_get_default_rotation() is 90
// on the WHY2025 badge, and a picture sent to the panel as it is shows tilted (CPP up to 0.2.2 did that). The BSP
// says how far the picture must be turned (counter-clockwise) onto the panel, bsp_display_get_rotation(). With
// automatic rotation on, that follows how the badge is held (BMI270 accelerometer, badge_bsp_rotation.c), like the
// Tanmatsu launcher (main/common/display.c). CPP keeps drawing its upright 720 x 720 picture; gfx_present turns it
// with the PPA into a second buffer and shows that. The panel is square, so the layout never changes. The user
// switches automatic rotation off for every app with Fn + R or the launcher's Settings; then the picture is only
// turned by the default rotation, the right way up for the badge held normally. Keys are not remapped (BSP).
#include "bsp/device.h"
#include "bsp/display.h"
#include "driver/ppa.h"
#include "esp_cache.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "gfx.h"

static const char* TAG = "cpc-gfx";

static ppa_client_handle_t rotate_ppa;   // NULL: no rotation possible, the picture goes to the panel unturned
static uint16_t*           rotate_buf;   // the turned picture, GFX_W * GFX_H RGB565 in PSRAM

bool gfx_init(void) {
    bsp_configuration_t cfg = {.display = {.requested_color_format = BSP_DISPLAY_COLOR_FORMAT_16_565RGB, .num_fbs = 2}};
    if (bsp_device_initialize(&cfg) != ESP_OK) {
        ESP_LOGE(TAG, "BSP init failed");
        return false;
    }
    size_t w = 0, h = 0;
    bsp_display_get_parameters(&w, &h, NULL, NULL);
    if (w != GFX_W || h != GFX_H) {
        ESP_LOGE(TAG, "unexpected panel %ux%u (this build is for the WHY2025 badge, 720x720)", (unsigned)w, (unsigned)h);
        return false;
    }
    gfx_fb = heap_caps_aligned_calloc(64, 1, GFX_W * GFX_H * 2, MALLOC_CAP_SPIRAM);
    if (!gfx_fb) return false;

    ppa_client_config_t pc = {.oper_type = PPA_OPERATION_SRM, .max_pending_trans_num = 1};
    rotate_buf             = heap_caps_aligned_calloc(64, 1, GFX_W * GFX_H * 2, MALLOC_CAP_SPIRAM);
    if (rotate_buf && ppa_register_client(&pc, &rotate_ppa) == ESP_OK) {
        // follow the badge's orientation; waits briefly for the first measurement so the first picture is upright
        esp_err_t r = bsp_display_set_auto_rotation(true);
        if (r != ESP_OK) ESP_LOGW(TAG, "automatic rotation not available (%s)", esp_err_to_name(r));
    } else {
        // still works: the picture is shown as drawn (tilted by the panel's default rotation, as before 0.3.0)
        ESP_LOGE(TAG, "no memory or PPA for rotating the picture: shown unturned");
        rotate_ppa = NULL;
    }
    ESP_LOGI(TAG, "display rotation %d (default %d), automatic %s", (int)bsp_display_get_rotation() * 90,
             (int)bsp_display_get_default_rotation() * 90,
             bsp_display_get_auto_rotation() && bsp_display_get_auto_rotation_setting() ? "on" : "off");
    return true;
}

void gfx_present(void) {
    static const ppa_srm_rotation_angle_t angles[4] = {PPA_SRM_ROTATION_ANGLE_0, PPA_SRM_ROTATION_ANGLE_90,
                                                       PPA_SRM_ROTATION_ANGLE_180, PPA_SRM_ROTATION_ANGLE_270};
    const size_t size = GFX_W * GFX_H * 2;
    esp_cache_msync(gfx_fb, size, ESP_CACHE_MSYNC_FLAG_DIR_C2M);
    int turn = (int)bsp_display_get_rotation() & 3;  // read every frame: a turn of the badge shows within a frame
    if (!rotate_ppa || turn == 0) {
        bsp_display_blit(0, 0, GFX_W, GFX_H, gfx_fb);
        return;
    }
    ppa_srm_oper_config_t op = {
        .in             = {.buffer = gfx_fb, .pic_w = GFX_W, .pic_h = GFX_H, .block_w = GFX_W, .block_h = GFX_H,
                           .srm_cm = PPA_SRM_COLOR_MODE_RGB565},
        .out            = {.buffer = rotate_buf, .buffer_size = size, .pic_w = GFX_W, .pic_h = GFX_H,
                           .srm_cm = PPA_SRM_COLOR_MODE_RGB565},
        .rotation_angle = angles[turn],
        .scale_x        = 1.0f,
        .scale_y        = 1.0f,
        .mode           = PPA_TRANS_MODE_BLOCKING,
    };
    if (ppa_do_scale_rotate_mirror(rotate_ppa, &op) == ESP_OK) {
        bsp_display_blit(0, 0, GFX_W, GFX_H, rotate_buf);
    } else {
        bsp_display_blit(0, 0, GFX_W, GFX_H, gfx_fb);  // better tilted than nothing
    }
}
