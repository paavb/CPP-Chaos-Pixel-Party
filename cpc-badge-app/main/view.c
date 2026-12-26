// Renders the whole screen from the app state. Portable: no ESP-IDF calls (tools/preview builds it on a PC).
#include <stdio.h>
#include <string.h>
#include "app.h"
#include "edit.h"
#include "gfx.h"

#define C_BG     gfx_hex(0x15151C)
#define C_PANEL  gfx_hex(0x24243A)
#define C_TEXT   gfx_hex(0xF0F0F0)
#define C_DIM    gfx_hex(0x9A9AB0)
#define C_OK     gfx_hex(0x46D17A)
#define C_WARN   gfx_hex(0xFFB020)
#define C_BAD    gfx_hex(0xFF5060)
#define C_ACCENT gfx_hex(0x66CCFF)

static const char* mode_name(int m) { return m == CPC_SELECT_MANUAL ? "manual" : m == CPC_SELECT_PREFERRED ? "preferred" : "auto"; }

// "48 x 48"
static void canvas_name(const cpc_format_t* f, char* out, size_t n) {
    if (f) snprintf(out, n, "%u x %u", f->w, f->h);
    else snprintf(out, n, "?");
}

cpc_rgb_t app_selected_colour(const app_t* a) {
    if (a->sel >= 0 && a->sel < CPC_PALETTE_SIZE) return a->palette[a->sel];
    return a->custom;
}

// ---------------------------------------------------------------- pieces
static uint16_t tone_colour(bt_ui_t t) {
    return t == BT_UI_OK ? C_OK : t == BT_UI_BUSY ? C_WARN : t == BT_UI_OFF ? C_DIM : C_BAD;
}

static beacon_svc_t beacon_state(const app_t* a) { return beacon_service(&a->bt, &a->bobs, a->now_ms); }

static uint16_t service_colour(beacon_svc_t s) {
    return s == BEACON_SVC_ACTIVE ? C_OK : s == BEACON_SVC_STARTING ? C_WARN : s == BEACON_SVC_FAILED ? C_BAD : C_DIM;
}
static uint16_t contrast(cpc_rgb_t c) {
    int l = 299 * CPC_R(c) + 587 * CPC_G(c) + 114 * CPC_B(c);
    return l > 128000 ? gfx_hex(0x000000) : gfx_hex(0xFFFFFF);
}

static const pending_t* find_pending(const app_t* a, int x, int y) {
    const pending_t* last = NULL;
    for (int i = 0; i < PENDING_MAX; i++)
        if (a->pending[i].used && a->pending[i].format == a->fmt->format && a->pending[i].x == x && a->pending[i].y == y) last = &a->pending[i];
    return last;
}

void app_set_format(app_t* a, const cpc_format_t* f) {
    a->fmt = f;
    cpc_canvas_init(&a->view, f->w, f->h, CPC_BACKGROUND);
    a->cx = f->w / 2;
    a->cy = f->h / 2;
}

// Square cells, as large as fit in the canvas area, and the picture in the middle of it.
typedef struct {
    int cell, x, y;
} layout_t;

static layout_t view_layout(const cpc_canvas_t* cv) {
    int cw = GFX_W / cv->w, ch = CANVAS_H / cv->h;
    int c  = cw < ch ? cw : ch;
    return (layout_t){.cell = c, .x = (GFX_W - cv->w * c) / 2, .y = CANVAS_Y + (CANVAS_H - cv->h * c) / 2};
}

static void draw_canvas(const app_t* a) {
    const cpc_canvas_t* cv = (a->role == ROLE_BEACON && a->authority) ? &a->authority->canvas : &a->view;
    const layout_t l    = view_layout(cv);
    const int      cell = l.cell, w = cv->w * cell, h = cv->h * cell;
    // around the canvas (nothing at 40 x 36, which fills the area)
    gfx_fill(0, CANVAS_Y, GFX_W, l.y - CANVAS_Y, C_BG);
    gfx_fill(0, l.y + h, GFX_W, CANVAS_Y + CANVAS_H - l.y - h, C_BG);
    gfx_fill(0, l.y, l.x, h, C_BG);
    gfx_fill(l.x + w, l.y, GFX_W - l.x - w, h, C_BG);
    for (int y = 0; y < cv->h; y++) {
        for (int x = 0; x < cv->w; x++) {
            int              px = l.x + x * cell, py = l.y + y * cell;
            const pending_t* p  = a->role == ROLE_PAINTER ? find_pending(a, x, y) : NULL;
            cpc_rgb_t        c  = p ? (p->op == CPC_OP_ERASE ? CPC_BACKGROUND : p->rgb) : cpc_canvas_get(cv, x, y);
            gfx_fill(px, py, cell, cell, gfx_hex(c));
            if (p) {  // pending: not yet accepted by the beacon. A small hollow square marks it.
                uint16_t m = contrast(c);
                int      o = cell / 3, s = cell - 2 * o;
                gfx_rect(px + o, py + o, s, s, 1, m);
            }
        }
    }
    // faint grid every 4 cells helps counting; it is drawn over, never stored
    for (int x = 4; x < cv->w; x += 4) gfx_fill(l.x + x * cell, l.y, 1, h, gfx_hex(0xE4E4EC));
    for (int y = 4; y < cv->h; y += 4) gfx_fill(l.x, l.y + y * cell, w, 1, gfx_hex(0xE4E4EC));
    // cursor
    cpc_rgb_t under = cpc_canvas_get(cv, a->cx, a->cy);
    uint16_t  cc    = contrast(under);
    int       qx = l.x + a->cx * cell, qy = l.y + a->cy * cell;
    gfx_rect(qx - 2, qy - 2, cell + 4, cell + 4, 2, cc);
    gfx_rect(qx - 4, qy - 4, cell + 8, cell + 8, 2, cc == gfx_hex(0) ? gfx_hex(0xFFFFFF) : 0);
}

static void draw_palette(const app_t* a) {
    gfx_fill(0, PALETTE_Y - 6, GFX_W, GFX_H - (PALETTE_Y - 6), C_BG);
    for (int i = 0; i < SLOTS; i++) {
        int       x = i * SWATCH;
        cpc_rgb_t c = i < CPC_PALETTE_SIZE ? a->palette[i] : a->custom;
        gfx_fill(x + 1, PALETTE_Y, SWATCH - 2, SWATCH, gfx_hex(c));
        if (i == CPC_PALETTE_SIZE) {  // custom slot: a small '#' marks it
            gfx_text(x + 8, PALETTE_Y + 4, "#", contrast(c), -1, 1);
        }
    }
    // selected: a high-contrast marker above and an outline
    int sx = a->sel * SWATCH;
    gfx_rect(sx - 1, PALETTE_Y - 3, SWATCH + 2, SWATCH + 6, 2, C_TEXT);
    gfx_fill(sx + 4, PALETTE_Y - 6, SWATCH - 8, 3, C_ACCENT);
}

static void draw_header(const app_t* a) {
    gfx_fill(0, 0, GFX_W, HEADER_H, C_BG);
    char      s[96];
    int       x = 8;
    // zone
    snprintf(s, sizeof(s), "%s", a->zone[0] ? a->zone : "--");
    x = gfx_text(x, 6, s, C_ACCENT, -1, 1) + 12;
    if (a->role == ROLE_BEACON) {
        // the verified service state, never just "the role was chosen"
        beacon_svc_t st = beacon_state(a);
        snprintf(s, sizeof(s), "BEACON %s", beacon_service_name(st));
        x = gfx_text(x, 6, s, service_colour(st), -1, 1) + 12;
        snprintf(s, sizeof(s), "painters %d  seq %lu", a->painters,
                 (unsigned long)(a->authority ? a->authority->head_seq : 0));
        x = gfx_text(x, 6, s, C_DIM, -1, 1) + 12;
    } else {
        // one diagnosis: Bluetooth, scanner, beacon heard, refused, connecting... (btstate.c)
        bt_ui_t        tone;
        painter_diag_t d = painter_diagnose(&a->bt, &a->pobs, a->now_ms);
        const char*    label = painter_diag_label(d, &tone);  // sets tone
        x = gfx_text(x, 6, label, tone_colour(tone), -1, 1) + 12;
    }
    // selected colour swatch + hex
    cpc_rgb_t c = app_selected_colour(a);
    char      h[8];
    cpc_format_hex(c, h);
    if (a->erase_mode) {
        x = gfx_text(x, 6, "ERASER", C_WARN, -1, 1) + 8;
    } else {
        gfx_fill(x, 5, 18, 18, gfx_hex(c));
        gfx_rect(x, 5, 18, 18, 1, C_TEXT);
        x = gfx_text(x + 24, 6, h, C_TEXT, -1, 1) + 8;
    }
    // message (right) or key hint
    uint32_t now = a->now_ms;
    if (a->message[0] && (int32_t)(a->message_until_ms - now) > 0) {
        gfx_text(GFX_W - 8 - gfx_text_width(a->message, 1) > x ? GFX_W - 8 - gfx_text_width(a->message, 1) : x, 6,
                 a->message, C_WARN, -1, 1);
    } else {
        gfx_text(GFX_W - 8 - gfx_text_width("Esc menu  H help", 1), 6, "Esc menu  H help", C_DIM, -1, 1);
    }
}

static void panel(int x, int y, int w, int h, const char* title) {
    gfx_fill(x, y, w, h, C_PANEL);
    gfx_rect(x, y, w, h, 2, C_ACCENT);
    if (title) gfx_text(x + 16, y + 12, title, C_ACCENT, -1, 2);
}

menu_ctx_t app_menu_ctx(const app_t* a) {
    bool connected = a->role == ROLE_PAINTER && a->link == LINK_CONNECTED && a->beacon_id != 0;
    bool beacon    = a->role == ROLE_BEACON;
    return (menu_ctx_t){.beacon_role  = beacon,
                        .connected    = connected,
                        .is_preferred = connected && a->set.preferred_beacon == a->beacon_id,
                        .have_recent  = a->set.recent_count > 0,
                        .placed       = beacon ? cpc_zone_placed(a->place.zone) : connected && a->zone[0] != 0,
                        .can_place    = beacon || (connected && a->authorized && a->place_supported)};
}

const char* view_menu_label(const app_t* a, menu_item_t item, char* buf, int len, char* status, int slen) {
    status[0] = 0;
    switch (item) {
        case MI_RESUME: snprintf(buf, len, "Resume"); break;
        case MI_BEACON:
            snprintf(buf, len, "Beacon");
            if (a->role == ROLE_BEACON) {
                if (a->zone[0]) snprintf(status, slen, "%s  %s", a->zone, beacon_service_name(beacon_state(a)));
                else snprintf(status, slen, "not placed");
            } else {
                bt_ui_t tone;
                snprintf(status, slen, "%s", painter_diag_label(painter_diagnose(&a->bt, &a->pobs, a->now_ms), &tone));
            }
            break;
        case MI_SETTINGS: {
            char t[48];
            snprintf(buf, len, "Settings");
            snprintf(status, slen, "%s", bt_switch_text(&a->bt, t, sizeof(t), NULL));
            break;
        }
        case MI_HELP:
            snprintf(buf, len, "Help & About");
            snprintf(status, slen, "H");
            break;
        case MI_CHOOSE_BEACON: snprintf(buf, len, "Choose beacon..."); break;
        case MI_MODE: snprintf(buf, len, "Selection: %s", mode_name(a->set.select_mode)); break;
        case MI_PREFER_THIS: snprintf(buf, len, "Make %s preferred", a->zone[0] ? a->zone : "this beacon"); break;
        case MI_RESYNC: snprintf(buf, len, "Resync canvas"); break;
        case MI_BEACON_STATUS:
            snprintf(buf, len, "Beacon status");
            snprintf(status, slen, "F3");
            break;
        case MI_EXPORT: snprintf(buf, len, "Export drawing to SD card"); break;
        case MI_POSITION: {
            char z[CPC_ZONE_LEN + 1];
            cpc_zone_str(a->place.zone, z);
            snprintf(buf, len, "Position: %s", z[0] ? z : "not placed");
            snprintf(status, slen, "Enter: %s", z[0] ? "change" : "place");
            break;
        }
        case MI_BLUETOOTH: {
            char        t[48];
            bt_switch_t w = bt_switch_action(&a->bt);
            snprintf(buf, len, "%s", bt_switch_text(&a->bt, t, sizeof(t), NULL));
            snprintf(status, slen, "Enter: %s", w == BT_SWITCH_OFF ? "off" : w == BT_SWITCH_ON ? "on" : "wait");
            break;
        }
        case MI_CLEAR_CUSTOM: snprintf(buf, len, "Forget recent colours"); break;
        case MI_EXIT: snprintf(buf, len, "Exit to launcher"); break;
        default: buf[0] = 0;
    }
    return buf;
}

// The help page: every key of the canvas, the version, and the way to the diagnostics.
static void draw_help(const app_t* a) {
    static const char* keys[][2] = {
        {"Arrows", "move the cursor (Shift: 4 cells)"},
        {"Space / Enter", "paint"},
        {"Backspace", "erase one pixel"},
        {"E", "eraser on/off"},
        {"P", "pen down: moving paints"},
        {"Tab  .  ]", "next colour"},
        {"Shift+Tab  ,  [", "previous colour"},
        {"#", "custom colour (#RRGGBB)"},
        {"C", "recent custom colours"},
        {"B", "Bluetooth on/off"},
        {"F2", "Bluetooth and connection details"},
        {"F3", "beacon status (beacon only)"},
        {"Esc  F1  M", "menu"},
        {"H  ?", "this help"},
        {"Fn + R", "automatic screen rotation on/off (all apps)"},
    };
    int w = 640, h = 610, x = (GFX_W - w) / 2, y = 50;
    panel(x, y, w, h, "Help");
    char s[80];
    snprintf(s, sizeof(s), "CPP %s", a->version);
    gfx_text(x + w - 16 - gfx_text_width(s, 1), y + 18, s, C_DIM, -1, 1);
    int ry = y + 64;
    for (size_t i = 0; i < sizeof(keys) / sizeof(keys[0]); i++, ry += 30) {
        gfx_text(x + 24, ry, keys[i][0], C_ACCENT, -1, 1);
        gfx_text(x + 220, ry, keys[i][1], C_TEXT, -1, 1);
    }
    gfx_text(x + 24, ry + 10, "Menu: Up/Down, Enter, Esc one step back, F1 back to the canvas", C_DIM, -1, 1);
    gfx_text(x + 16, y + h - 28, "Enter: Bluetooth and connection details   Esc: back", C_DIM, -1, 1);
}

static void draw_menu(const app_t* a) {
    if (a->menu.page == MENU_PAGE_HELP) {
        draw_help(a);
        return;
    }
    static const char* titles[] = {"Menu", "Beacon", "Settings", "Help"};
    menu_ctx_t  c = app_menu_ctx(a);
    menu_item_t items[MENU_ITEMS_MAX];
    int         n = menu_items(a->menu.page, &c, items);
    int         w = 520, h = 104 + n * 36, x = (GFX_W - w) / 2, y = 140;
    char        buf[64], st[64];
    panel(x, y, w, h, titles[a->menu.page]);
    for (int i = 0; i < n; i++) {
        int  ry  = y + 58 + i * 36;
        bool sel = i == a->menu.sel;
        if (sel) gfx_fill(x + 8, ry - 8, w - 16, 32, gfx_hex(0x3A3A5A));
        gfx_text(x + 16, ry, sel ? ">" : " ", C_ACCENT, -1, 1);
        gfx_text(x + 36, ry, view_menu_label(a, items[i], buf, sizeof(buf), st, sizeof(st)), sel ? C_TEXT : C_DIM, -1, 1);
        if (st[0]) gfx_text(x + w - 20 - gfx_text_width(st, 1), ry, st, C_DIM, -1, 1);
    }
    gfx_text(x + 16, y + h - 28,
             a->menu.page == MENU_PAGE_MAIN ? "Enter: open   Esc: canvas" : "Enter: choose   Esc: back   F1: canvas", C_DIM,
             -1, 1);
}

static void draw_list(const app_t* a) {
    int w = 560, h = 120 + LIST_MAX * 40, x = (GFX_W - w) / 2, y = 100;
    panel(x, y, w, h, "Nearby beacons");
    if (app_list_n == 0) gfx_text(x + 24, y + 70, "None heard yet. Is a beacon running?", C_DIM, -1, 1);
    for (int i = 0; i < app_list_n; i++) {
        char s[80], size[16];
        canvas_name(cpc_format_find(app_list[i].format), size, sizeof(size));
        snprintf(s, sizeof(s), "%-4s  beacon %08lX  %4d dBm  %s%s", app_list[i].zone[0] ? app_list[i].zone : "--",
                 (unsigned long)app_list[i].beacon_id, app_list[i].rssi, size,
                 !app_list[i].zone[0]                               ? "  (not placed)"
                 : app_list[i].beacon_id == a->set.preferred_beacon ? "  (preferred)"
                                                                    : "");
        int ry = y + 70 + i * 40;
        if (i == a->list_sel) gfx_fill(x + 8, ry - 6, w - 16, 32, gfx_hex(0x3A3A5A));
        gfx_text(x + 24, ry, s, i == a->list_sel ? C_TEXT : C_DIM, -1, 1);
    }
    gfx_text(x + 16, y + h - 28, "Enter connects (manual mode), Esc closes", C_DIM, -1, 1);
}

static void draw_editor(const app_t* a) {
    static const char* titles[] = {"", "Venue ID", "Venue passphrase", "Beacon position", "Nickname (optional)",
                                   "Custom colour #RRGGBB", "Beacon position"};
    int w = 600, h = 200, x = (GFX_W - w) / 2, y = 240;
    panel(x, y, w, h, titles[a->edit]);
    char   s[72];
    size_t len = strlen(a->edit_buf), max = edit_max_len(a->edit);
    snprintf(s, sizeof(s), "%s%s", a->edit_buf, len < max ? "_" : "");  // no cursor when full
    gfx_text(x + 24, y + 80, s, C_TEXT, -1, 2);
    char count[24];  // "4294967295/4294967295" fits
    snprintf(count, sizeof(count), "%u/%u", (unsigned)len, (unsigned)max);
    gfx_text(x + w - 16 - gfx_text_width(count, 1), y + 16, count, len >= max ? C_WARN : C_DIM, -1, 1);
    if (a->edit == EDIT_HEX) {
        cpc_rgb_t c;
        bool      ok = cpc_parse_hex(a->edit_buf, &c);
        if (ok) {
            gfx_fill(x + w - 110, y + 64, 80, 60, gfx_hex(c));
            gfx_rect(x + w - 110, y + 64, 80, 60, 2, C_TEXT);
        }
        gfx_text(x + 24, y + 150, ok ? "Enter: use this colour   Esc: cancel" : "Type 6 hex digits, e.g. #FF8800",
                 ok ? C_OK : C_DIM, -1, 1);
    } else if (a->edit == EDIT_ZONE || a->edit == EDIT_PLACE) {  // 0.3.0: a grid cell, or empty
        gfx_text(x + 24, y + 128, "Grid cell: letters then a number, e.g. A1, D3, AA12. Empty: not placed", C_DIM, -1, 1);
        gfx_text(x + 24, y + 150, "Enter: save   Esc: cancel   Backspace: delete", C_DIM, -1, 1);
    } else {
        gfx_text(x + 24, y + 150, "Enter: save   Esc: cancel   Backspace: delete", C_DIM, -1, 1);
    }
}

static void draw_role(const app_t* a) {
    gfx_clear(C_BG);
    // a rainbow band across the top: the palette, as a greeting
    for (int i = 0; i < CPC_PALETTE_SIZE; i++) gfx_fill(i * GFX_W / CPC_PALETTE_SIZE, 0, GFX_W / CPC_PALETTE_SIZE + 1, 14, gfx_hex(a->palette[i]));
    gfx_text(60, 70, "Chaos Pixel Party", C_TEXT, -1, 4);
    gfx_text(64, 140, "Choose what this badge is today:", C_DIM, -1, 1);
    static const char* name[] = {"PAINTER", "BEACON"};
    static const char* desc[] = {"Walk up to a beacon and draw in its zone.",
                                 "Hold the canvas of one zone; painters nearby draw on it."};
    for (int i = 0; i < 2; i++) {
        int y = 190 + i * 150;
        gfx_fill(60, y, 600, 120, i == a->role_sel ? gfx_hex(0x2E2E50) : C_PANEL);
        gfx_rect(60, y, 600, 120, i == a->role_sel ? 4 : 2, i == a->role_sel ? C_ACCENT : C_DIM);
        char n[4];
        snprintf(n, sizeof(n), "%d", i + 1);
        gfx_text(84, y + 28, n, C_ACCENT, -1, 4);
        gfx_text(160, y + 28, name[i], C_TEXT, -1, 3);
        gfx_text(160, y + 82, desc[i], C_DIM, -1, 1);
    }
    char s[120], size[16];
    canvas_name(a->fmt, size, sizeof(size));
    snprintf(s, sizeof(s), "Venue: %s   Beacon: %s, %s pixels   Selection: %s", a->set.venue_id,
             a->set.zone[0] ? a->set.zone : "not placed", size, mode_name(a->set.select_mode));
    gfx_text(60, 520, s, C_DIM, -1, 1);
    snprintf(s, sizeof(s), "This badge: %08lX     CPP %s", (unsigned long)a->device_id, a->version);
    gfx_text(60, 548, s, C_DIM, -1, 1);
    // the Bluetooth switch, before the role is chosen (0.2.1): state as confirmed by the BLE task
    {
        char    t[64];
        bt_ui_t tone;
        bt_switch_text(&a->bt, t, sizeof(t), &tone);
        if (a->bt.power == BT_FAILED) snprintf(t, sizeof(t), "Bluetooth: ERROR");          // details below
        else if (a->bt.power == BT_STARTING) snprintf(t, sizeof(t), "Bluetooth: STARTING..."); // step below
        gfx_fill(60, 470, 600, 36, C_PANEL);
        gfx_rect(60, 470, 600, 36, 2, tone_colour(tone));
        gfx_text(76, 476, t, tone_colour(tone), -1, 2);
        const char* h = bt_switch_hint(&a->bt);
        gfx_text(660 - 16 - gfx_text_width(h, 1), 482, h, C_DIM, -1, 1);
        if (a->bt.power == BT_FAILED) gfx_text(60, 580, a->bt.error, C_BAD, -1, 1);
        else if (a->bt.power == BT_STARTING) {
            snprintf(t, sizeof(t), "step: %s", bt_step_name(a->bt.step));
            gfx_text(60, 580, t, C_WARN, -1, 1);
        }
    }
    gfx_text(60, 610, "1 / 2 or Up/Down + Enter: start   B: Bluetooth on/off   F2: details   S: setup", C_TEXT, -1, 1);
    gfx_text(60, 630, "Esc: launcher", C_DIM, -1, 1);
    if (a->bt.previous[0] && a->bt.power != BT_FAILED && a->bt.power != BT_STARTING) gfx_text(60, 580, a->bt.previous, C_WARN, -1, 1);
    if (a->message[0] && (int32_t)(a->message_until_ms - a->now_ms) > 0) gfx_text(60, 650, a->message, C_WARN, -1, 1);
}

static void draw_setup(const app_t* a) {
    gfx_clear(C_BG);
    gfx_text(60, 50, "Setup", C_TEXT, -1, 3);
    gfx_text(60, 110, "Use the same venue ID and passphrase on every badge.", C_DIM, -1, 1);
    char        stars[48];
    size_t      pl = strlen(a->set.passphrase);
    for (size_t i = 0; i < pl && i < sizeof(stars) - 1; i++) stars[i] = '*';
    stars[pl < sizeof(stars) - 1 ? pl : sizeof(stars) - 1] = 0;
    char size[16], canvas[32];
    canvas_name(a->fmt, size, sizeof(size));
    snprintf(canvas, sizeof(canvas), "%s pixels", size);
    const char* labels[SETUP_COUNT] = {"Venue ID", "Venue passphrase", "Beacon position", "Beacon canvas", "Nickname",
                                       "Beacon selection", "Back"};
    const char* values[SETUP_COUNT] = {a->set.venue_id, stars, a->set.zone[0] ? a->set.zone : "not placed", canvas,
                                       a->set.nickname[0] ? a->set.nickname : "(anonymous)",
                                       mode_name(a->set.select_mode), ""};
    for (int i = 0; i < SETUP_COUNT; i++) {
        int y = 160 + i * 54;
        if (i == a->setup_sel) gfx_fill(50, y - 10, 620, 44, gfx_hex(0x2E2E50));
        gfx_text(70, y, labels[i], i == a->setup_sel ? C_TEXT : C_DIM, -1, 1);
        gfx_text(300, y, values[i], C_TEXT, -1, 1);
    }
    if (a->setup_sel == SETUP_CANVAS)
        gfx_text(60, 560, "Each size keeps its own drawing. Painters follow the beacon.", C_DIM, -1, 1);
    gfx_text(60, 590, "Up/Down: choose   Enter: edit   Left/Right: other value   Esc: back", C_DIM, -1, 1);
    if (a->edit != EDIT_NONE) draw_editor(a);
}

// ---------------------------------------------------------------- Bluetooth and beacon status screens
// Label on the left, value from x = 300; a value longer than the line wraps at spaces (lines of 26 px).
static int row(int y, const char* label, const char* value, uint16_t col) {
    gfx_text(60, y, label, C_DIM, -1, 1);
    const int max = (GFX_W - 300 - 20) / gfx_text_width("M", 1);
    char      line[128];
    size_t    len = strlen(value), pos = 0;
    do {
        size_t n = len - pos;
        if ((int)n > max) {
            n = (size_t)max;
            while (n > 0 && value[pos + n] != ' ') n--;
            if (n == 0) n = (size_t)max;  // no space: hard break
        }
        if (n >= sizeof(line)) n = sizeof(line) - 1;
        memcpy(line, value + pos, n);
        line[n] = 0;
        gfx_text(300, y, line, col, -1, 1);
        pos += n;
        while (pos < len && value[pos] == ' ') pos++;
        if (pos < len) y += 22;
    } while (pos < len);
    return y + 30;
}

static void addr_str(const app_t* a, char* s, int n) {
    if (a->bt.have_addr)
        snprintf(s, n, "%02X:%02X:%02X:%02X:%02X:%02X", a->bt.addr[5], a->bt.addr[4], a->bt.addr[3], a->bt.addr[2],
                 a->bt.addr[1], a->bt.addr[0]);
    else snprintf(s, n, "unknown (Bluetooth not on)");
}

static int draw_bt_core(const app_t* a, int y) {
    char    s[120];
    bt_ui_t tone;
    const char* sub = bt_subsystem_text(&a->bt, &tone);
    y = row(y, "Bluetooth", a->bt.power == BT_ON ? "ON" : a->bt.power == BT_OFF ? "OFF" : bt_power_name(a->bt.power),
            tone_colour(tone));
    y = row(y, "Subsystem", sub, tone_colour(tone));
    if (a->bt.power == BT_STARTING || a->bt.power == BT_STOPPING) {
        snprintf(s, sizeof(s), "%s  (%lu s)", bt_step_name(a->bt.step),
                 (unsigned long)((a->now_ms - a->bt.step_since_ms) / 1000));
        y = row(y, "Step", s, C_WARN);
    }
    if (a->bt.power == BT_FAILED) {
        y = row(y, "Error", a->bt.error, C_BAD);
    }
    addr_str(a, s, sizeof(s));
    y = row(y, "BLE address", s, C_TEXT);
    y = row(y, "Radio firmware (C6)", a->bt.c6_fw[0] ? a->bt.c6_fw : "unknown", C_TEXT);
    return y;
}

static void draw_bluetooth(const app_t* a) {
    gfx_clear(C_BG);
    gfx_text(60, 40, "Bluetooth", C_TEXT, -1, 3);
    int  y = draw_bt_core(a, 110);
    char s[120];
    y += 10;
    if (a->role == ROLE_PAINTER) {
        bt_ui_t        tone;
        painter_diag_t d = painter_diagnose(&a->bt, &a->pobs, a->now_ms);
        const char*    scanner = a->bt.power != BT_ON ? (a->bt.power == BT_STARTING ? "Initializing" : "Off")
                                 : a->pobs.scan_active ? "Active"
                                 : a->pobs.scan_fail_ms ? "Unavailable"
                                                        : "Initializing";
        if (a->pobs.scan_fail_ms && !a->pobs.scan_active && a->bt.power == BT_ON) {
            snprintf(s, sizeof(s), "Unavailable (error %d)", a->pobs.scan_rc);
            scanner = s;
        }
        y = row(y, "Scanner", scanner, a->bt.power != BT_ON ? C_DIM : a->pobs.scan_active ? C_OK : C_WARN);
        char auth[96];
        if (a->pobs.authorized) snprintf(auth, sizeof(auth), "Authorized by beacon %08lX", (unsigned long)a->beacon_id);
        else if (d == PD_NOT_AUTHORIZED) snprintf(auth, sizeof(auth), "Not authorized: %s", a->reject_reason);
        else snprintf(auth, sizeof(auth), "Not connected to a beacon (nothing to authorize yet)");
        y = row(y, "Authorization", auth, a->pobs.authorized ? C_OK : d == PD_NOT_AUTHORIZED ? C_BAD : C_DIM);
        char det[96];
        if (a->pobs.heard) snprintf(det, sizeof(det), "Detected: %d (strongest %d dBm)", a->pobs.heard, a->pobs.best_rssi);
        else if (d == PD_OTHER_VENUE) snprintf(det, sizeof(det), "Not detected (only beacons of another venue ID)");
        else snprintf(det, sizeof(det), "Not detected");
        y = row(y, "Beacon", det, a->pobs.heard ? C_OK : C_WARN);
        const char* label = painter_diag_label(d, &tone);  // sets tone: evaluate before using it
        y = row(y, "Status", label, tone_colour(tone));
        const char* hint = d == PD_BEACON_DETECTED && a->detect_hint[0] ? a->detect_hint : painter_diag_hint(d);
        if (hint[0]) y = row(y, "", hint, C_TEXT);
    } else if (a->role == ROLE_BEACON) {
        beacon_svc_t st = beacon_state(a);
        y = row(y, "Beacon service", beacon_service_name(st), service_colour(st));
        y = row(y, "", "Details: F3 Beacon status", C_DIM);
    } else {
        y = row(y, "", a->bt.power == BT_ON ? "On and idle: no role chosen yet. Painter searches for beacons, Beacon advertises."
                                            : "Choose Painter or Beacon to use Bluetooth; B switches it on now.", C_DIM);
    }
    if (a->bt.previous[0]) y = row(y + 10, "Last run", a->bt.previous, C_WARN);
    char keys[64];
    bt_switch_t act = bt_switch_action(&a->bt);
    snprintf(keys, sizeof(keys), "%s   Esc: back",
             act == BT_SWITCH_BUSY ? "please wait..." : act == BT_SWITCH_OFF ? "B / Enter: switch OFF"
             : a->bt.power == BT_FAILED ? "B / Enter: try again" : "B / Enter: switch ON");
    gfx_text(60, 650, keys, C_TEXT, -1, 1);
    if (a->message[0] && (int32_t)(a->message_until_ms - a->now_ms) > 0) gfx_text(60, 680, a->message, C_WARN, -1, 1);
}

static void draw_beacon_status(const app_t* a) {
    gfx_clear(C_BG);
    beacon_svc_t st  = beacon_state(a);
    uint16_t     col = service_colour(st);
    // big, unmistakable state: colour band + word
    gfx_fill(0, 0, GFX_W, 12, col);
    gfx_text(60, 34, "BEACON STATUS", C_TEXT, -1, 3);
    gfx_fill(60, 90, 600, 64, C_PANEL);
    gfx_rect(60, 90, 600, 64, 3, col);
    char s[128];
    snprintf(s, sizeof(s), "Service: %s", beacon_service_name(st));
    gfx_text(80, 106, s, col, -1, 2);
    int y = 176;
    bt_ui_t     tone;
    const char* sub = bt_subsystem_text(&a->bt, &tone);  // sets tone
    y = row(y, "Bluetooth", sub, tone_colour(tone));
    bt_ui_t        ptone;
    beacon_phase_t ph = beacon_phase(&a->bt, &a->bobs, a->now_ms);
    const char*    plabel = beacon_phase_label(ph, &ptone);  // sets ptone
    if (ph == BP_ADV_ACTIVE && !a->zone[0])  // 0.3.0: reachable, but nothing to draw on until it is placed
        y = row(y, "Beacon", "Advertising: not placed, painters can only place it", C_WARN);
    else
        y = row(y, "Beacon", plabel, tone_colour(ptone));
    char adv[72];
    beacon_adv_text(&a->bt, &a->bobs, a->now_ms, adv, sizeof(adv));
    y = row(y, "Advertising", adv, a->bobs.adv_active ? C_OK : C_WARN);
    if (a->bt.power == BT_STARTING) {
        snprintf(s, sizeof(s), "%s  (%lu s)", bt_step_name(a->bt.step), (unsigned long)((a->now_ms - a->bt.step_since_ms) / 1000));
        y = row(y, "Starting", s, C_WARN);
    }
    if (st == BEACON_SVC_FAILED) {
        if (a->bt.power == BT_FAILED) snprintf(s, sizeof(s), "%s", a->bt.error);
        else if (!a->bobs.services_ok) snprintf(s, sizeof(s), "GATT service registration failed");
        else snprintf(s, sizeof(s), "advertising could not start (%d)", a->bobs.adv_rc);
        y = row(y, "Startup result", s, C_BAD);
    } else if (st == BEACON_SVC_ACTIVE) {
        y = row(y, "Startup result", "advertising confirmed by the BLE stack", C_OK);
    }
    snprintf(s, sizeof(s), "%08lX   zone %s   venue %s", (unsigned long)a->beacon_id, a->zone[0] ? a->zone : "--",
             a->set.venue_id);
    y = row(y, "Beacon ID", s, C_TEXT);
    char addr[40];
    addr_str(a, addr, sizeof(addr));
    snprintf(s, sizeof(s), "badge %08lX   BLE %s", (unsigned long)a->device_id, addr);
    y = row(y, "Host badge", s, C_TEXT);
    if (a->zone[0]) {
        char size[16];
        canvas_name(a->fmt, size, sizeof(size));
        snprintf(s, sizeof(s), "%s, %s pixels (by hand, version %lu)", a->zone, size, (unsigned long)a->place.version);
        y = row(y, "Grid position", s, C_TEXT);
    } else {
        y = row(y, "Grid position", "not placed: Esc > Beacon > Position", C_WARN);
    }
    y = row(y, "Position source", "set by a person; this badge has no GPS", C_DIM);
    if (a->peers_n == 0) {
        y = row(y, "Connected painters", "none", C_DIM);
    } else {
        for (int i = 0; i < a->peers_n; i++) {
            char sig[24];
            if (a->peers[i].rssi) snprintf(sig, sizeof(sig), "%d dBm", a->peers[i].rssi);
            else snprintf(sig, sizeof(sig), "signal not measured");
            if (a->peers[i].authorized)
                snprintf(s, sizeof(s), "badge %08lX  authorized  %s", (unsigned long)a->peers[i].device_id, sig);
            else snprintf(s, sizeof(s), "connected, authorizing...  %s", sig);
            y = row(y, i == 0 ? "Connected painters" : "", s, a->peers[i].authorized ? C_OK : C_WARN);
        }
    }
    y = row(y, "", "Signal strength (RSSI) is not a distance. Listening scanners cannot be seen.", C_DIM);
    char up[16], ago[48];
    if (a->bobs.adv_checked_ms) {
        bt_format_uptime(a->bobs.adv_checked_ms, up, sizeof(up));
        snprintf(ago, sizeof(ago), "uptime %s (%.1f s ago)", up, (a->now_ms - a->bobs.adv_checked_ms) / 1000.0);
    } else {
        snprintf(ago, sizeof(ago), "not yet");
    }
    y = row(y, "Last status check", ago, C_TEXT);
    const char* keys = st == BEACON_SVC_FAILED ? "B / R: try again   C: canvas   F2: Bluetooth details"
                                               : "B: Bluetooth on/off   C: canvas   F2: details   F1 (canvas): menu";
    gfx_text(60, 680, keys, C_TEXT, -1, 1);
    if (a->message[0] && (int32_t)(a->message_until_ms - a->now_ms) > 0) gfx_text(60, 700, a->message, C_WARN, -1, 1);
}

void view_draw(const app_t* a) {
    switch (a->screen) {
        case SCREEN_ROLE: draw_role(a); return;
        case SCREEN_SETUP: draw_setup(a); return;
        case SCREEN_BLUETOOTH: draw_bluetooth(a); return;
        case SCREEN_BEACON: draw_beacon_status(a); return;
        case SCREEN_CANVAS: break;
    }
    gfx_fill(0, HEADER_H, GFX_W, CANVAS_Y - HEADER_H, C_BG);
    draw_canvas(a);
    draw_header(a);
    draw_palette(a);
    if (a->menu.open) draw_menu(a);
    if (a->list_open) draw_list(a);
    if (a->edit != EDIT_NONE) draw_editor(a);
}
