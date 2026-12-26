// Desktop preview: renders badge screens from a fake app state into PPM files, using the badge's own
// view.c/gfx.c and the CPC core. This checks layout without a badge; it says nothing about BLE.
// Build: make -C tools preview
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "app.h"
#include "gfx.h"

app_t        app;
list_entry_t app_list[LIST_MAX];
int          app_list_n;
void         app_lock(void) {}
void         app_unlock(void) {}
void         app_message(const char* fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(app.message, sizeof(app.message), fmt, ap);
    va_end(ap);
    app.message_until_ms = app.now_ms + 3000;
}

static void save(const char* path) {
    FILE* f = fopen(path, "wb");
    fprintf(f, "P6\n%d %d\n255\n", GFX_W, GFX_H);
    for (int i = 0; i < GFX_W * GFX_H; i++) {
        uint16_t p = gfx_fb[i];
        uint8_t  rgb[3] = {(uint8_t)((p >> 11) << 3), (uint8_t)(((p >> 5) & 63) << 2), (uint8_t)((p & 31) << 3)};
        fwrite(rgb, 1, 3, f);
    }
    fclose(f);
}

static void doodle(cpc_canvas_t* c) {
    // a small heart and a rainbow line, so the preview has something to show
    static const char* heart[] = {".XX...XX.", "XXXX.XXXX", "XXXXXXXXX", ".XXXXXXX.", "..XXXXX..", "...XXX...", "....X...."};
    for (int y = 0; y < 7; y++)
        for (int x = 0; x < 9; x++)
            if (heart[y][x] == 'X') cpc_canvas_set(c, 6 + x, 8 + y, 0xE8304A);
    for (int x = 0; x < CPC_PALETTE_SIZE - 6; x++) cpc_canvas_set(c, 4 + x, 24, app.palette[x]);
    cpc_canvas_set(c, 30, 10, 0x123456);
}

int main(int argc, char** argv) {
    const char*         dir = argc > 1 ? argv[1] : ".";
    const cpc_format_t* fmt = cpc_format_find((uint8_t)(argc > 2 ? atoi(argv[2]) : CPC_FORMAT_48X48));
    if (!fmt) return 2;
    char        path[256];
    gfx_fb = calloc(GFX_W * GFX_H, 2);
    cpc_palette_default(app.palette);
    strcpy(app.set.venue_id, "home");
    strcpy(app.set.passphrase, "cpc-home-test");
    strcpy(app.set.zone, "D2");
    app.device_id = 0x5A17C0DE;
    strcpy(app.version, "0.4.0 (revision 1)");
    app.now_ms = 754000;
    app.custom    = 0xFF8800;

    app_set_format(&app, fmt);
    app.screen = SCREEN_ROLE;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/role.ppm", dir);
    save(path);
    // the Bluetooth switch before the role is chosen (0.2.1)
    app.bt = (bt_info_t){.power = BT_STARTING, .step = BTS_CTRL_ENABLE, .step_since_ms = app.now_ms - 1000};
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/role_bt_starting.ppm", dir);
    save(path);
    app.bt = (bt_info_t){.power = BT_ON, .step = BTS_READY, .synced = true};
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/role_bt_on.ppm", dir);
    save(path);
    app.bt = (bt_info_t){.power = BT_FAILED, .step = BTS_LINK, .err = 263};
    snprintf(app.bt.error, sizeof(app.bt.error), "ESP-Hosted link failed (263): no ESP-Hosted link to the C6");
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/role_bt_failed.ppm", dir);
    save(path);
    app.bt = (bt_info_t){0};

    app.screen    = SCREEN_SETUP;
    app.setup_sel = 1;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/setup.ppm", dir);
    save(path);
    app.setup_sel = SETUP_CANVAS;  // 0.4.0
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/setup_canvas.ppm", dir);
    save(path);

    app.screen = SCREEN_CANVAS;
    app.role   = ROLE_PAINTER;
    app_set_format(&app, fmt);
    doodle(&app.view);
    strcpy(app.zone, "D2");
    app.link       = LINK_CONNECTED;
    app.authorized = true;
    app.bt         = (bt_info_t){.power = BT_ON, .step = BTS_READY, .synced = true, .have_addr = true,
                                 .addr = {0x11, 0x22, 0x33, 0x44, 0x55, 0x66}, .c6_fw = "2.12.3"};
    app.pobs       = (painter_obs_t){.scan_active = true, .heard = 1, .best_rssi = -58, .connected = true, .authorized = true};
    app.beacon_id  = 0x1A2B3C4D;
    app.place      = (cpc_position_t){{'D', '2', 0, 0}, 3};  // 0.3.0: the connected beacon's position
    app.place_supported = true;
    app.cx         = 12;
    app.cy         = 12;
    app.sel        = 4;
    app.pending[0] = (pending_t){.used = true, .format = fmt->format, .x = 12, .y = 11, .op = CPC_OP_PAINT, .rgb = app.palette[4]};
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/painter.ppm", dir);
    save(path);

    // the Esc menu (0.3.0): main page on Resume, the painter's Beacon page, Settings, Help
    app.set.recent_count     = 1;
    app.set.recent_custom[0] = 0xFF8800;
    menu_open(&app.menu);
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/menu.ppm", dir);
    save(path);
    app.menu.page = MENU_PAGE_BEACON;
    app.menu.sel  = 1;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/menu_beacon.ppm", dir);
    save(path);
    app.menu.page = MENU_PAGE_SETTINGS;
    app.menu.sel  = 0;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/menu_settings.ppm", dir);
    save(path);
    menu_open_help(&app.menu);
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/help.ppm", dir);
    save(path);
    app.menu.open = false;

    app.edit = EDIT_HEX;
    strcpy(app.edit_buf, "#FF8800");
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/hex.ppm", dir);
    save(path);
    app.edit = EDIT_NONE;

    app.list_open = true;
    app_list_n    = 3;
    app_list[0]   = (list_entry_t){0x1A2B3C4D, "D2", -58, CPC_FORMAT_48X48};
    app_list[1]   = (list_entry_t){0x99887766, "B3", -81, CPC_FORMAT_40X36};
    app_list[2]   = (list_entry_t){0x55AA0042, "", -66, CPC_FORMAT_48X48};  // 0.3.0: a beacon nobody has placed yet
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/list.ppm", dir);
    save(path);
    app.list_open = false;

    // 0.3.0: placing the connected beacon (Esc > Beacon > Position)
    app.edit = EDIT_PLACE;
    strcpy(app.edit_buf, "D3");
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/place.ppm", dir);
    save(path);
    app.edit = EDIT_NONE;

    // painter diagnostics: Bluetooth screen while no beacon is heard, then a failed start
    app.pobs   = (painter_obs_t){.scan_active = true};
    app.screen = SCREEN_BLUETOOTH;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/bluetooth_painter.ppm", dir);
    save(path);
    app.screen = SCREEN_CANVAS;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/painter_no_beacon.ppm", dir);
    save(path);
    app.bt = (bt_info_t){.power = BT_FAILED, .step = BTS_CTRL_INIT, .err = -1};
    snprintf(app.bt.error, sizeof(app.bt.error), "BLE controller init (C6) failed (-1): the C6 firmware may not offer Bluetooth");
    strcpy(app.bt.previous, "previous run stopped in: STARTING 5 BLE controller enable (C6)");
    app.screen = SCREEN_BLUETOOTH;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/bluetooth_failed.ppm", dir);
    save(path);
    app.bt.previous[0] = 0;

    static cpc_authority_t auth;
    cpc_authority_init(&auth, "D2", 1, fmt->config_version, fmt->w, fmt->h);
    auth.head_seq  = 42;
    app.role       = ROLE_BEACON;
    app.authority  = &auth;
    app.link       = LINK_ADVERTISING;
    app.painters   = 1;
    app.sel        = CPC_PALETTE_SIZE;  // custom slot
    app.pending[0].used = false;
    app.bt   = (bt_info_t){.power = BT_ON, .step = BTS_READY, .synced = true, .have_addr = true,
                           .addr = {0xA1, 0xB2, 0xC3, 0xD4, 0xE5, 0xF6}, .c6_fw = "2.12.3"};
    app.bobs = (beacon_obs_t){.services_ok = true, .adv_active = true, .adv_checked_ms = app.now_ms - 300,
                              .open_conns = 1, .max_conns = 4};
    app.beacon_id = app.device_id;
    app.peers_n   = 1;
    app.peers[0]  = (peer_t){.device_id = 0x5A17C0DE, .authorized = true, .rssi = -61};
    app_message("painter 5A17C0DE authorized");
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/beacon.ppm", dir);
    save(path);
    screen_t was = app.screen;
    app.screen   = SCREEN_CANVAS;
    menu_open(&app.menu);
    app.menu.page = MENU_PAGE_BEACON;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/menu_beacon_role.ppm", dir);
    save(path);
    app.menu.open = false;
    app.screen    = was;
    app.message[0] = 0;
    app.screen = SCREEN_BEACON;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/beacon_status_active.ppm", dir);
    save(path);
    app.bt      = (bt_info_t){.power = BT_STARTING, .step = BTS_CTRL_ENABLE, .step_since_ms = app.now_ms - 2000};
    app.bobs    = (beacon_obs_t){.max_conns = 4};
    app.peers_n = 0;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/beacon_status_starting.ppm", dir);
    save(path);
    app.bt = (bt_info_t){.power = BT_FAILED, .step = BTS_HOST_SYNC, .err = -1};
    snprintf(app.bt.error, sizeof(app.bt.error), "host/controller sync failed (-1): no HCI answer from the C6 controller");
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/beacon_status_failed.ppm", dir);
    save(path);
    // 0.3.0: a beacon that nobody has placed: status screen and menu
    app.bt   = (bt_info_t){.power = BT_ON, .step = BTS_READY, .synced = true, .have_addr = true,
                           .addr = {0xA1, 0xB2, 0xC3, 0xD4, 0xE5, 0xF6}, .c6_fw = "2.12.3"};
    app.bobs = (beacon_obs_t){.services_ok = true, .adv_active = true, .adv_checked_ms = app.now_ms - 300, .max_conns = 4};
    app.zone[0]  = 0;
    app.place    = (cpc_position_t){{0}, 0};
    app.screen   = SCREEN_BEACON;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/beacon_unplaced.ppm", dir);
    save(path);
    app.screen = SCREEN_CANVAS;
    menu_open(&app.menu);
    app.menu.page = MENU_PAGE_BEACON;
    view_draw(&app);
    snprintf(path, sizeof(path), "%s/menu_beacon_unplaced.ppm", dir);
    save(path);
    app.menu.open = false;
    printf("rendered to %s\n", dir);
    return 0;
}
