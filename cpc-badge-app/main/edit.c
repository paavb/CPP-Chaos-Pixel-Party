// Text editor rules: see edit.h. No snprintf("%s") into fixed buffers: lengths are checked, then memcpy.
#include "edit.h"
#include <stdio.h>
#include <string.h>

// Field sizes come from the settings themselves, so changing a field in app.h changes its limit here too.
#define FIELD_SIZE(member) sizeof(((settings_t*)0)->member)

size_t edit_max_len(edit_field_t f) {
    switch (f) {
        case EDIT_VENUE: return FIELD_SIZE(venue_id) - 1;    // 23
        case EDIT_PASS: return FIELD_SIZE(passphrase) - 1;   // 47
        case EDIT_ZONE: return FIELD_SIZE(zone) - 1;         // 4 (CPC_ZONE_LEN)
        case EDIT_NICK: return FIELD_SIZE(nickname) - 1;     // 15
        case EDIT_HEX: return 7;                             // "#RRGGBB"
        case EDIT_PLACE: return CPC_ZONE_LEN;                // 4: "AA12"
        default: return 0;
    }
}

bool edit_copy(char* dst, size_t dst_size, const char* src) {
    size_t n = strlen(src);
    if (n >= dst_size) return false;  // would not fit with its NUL: refuse rather than cut it off
    memcpy(dst, src, n + 1);
    return true;
}

void edit_begin(edit_field_t f, const settings_t* s, char* buf, size_t buf_size) {
    const char* src = f == EDIT_VENUE ? s->venue_id
                      : f == EDIT_PASS ? s->passphrase
                      : f == EDIT_ZONE ? s->zone
                      : f == EDIT_NICK ? s->nickname
                      : f == EDIT_HEX  ? "#"
                                       : "";  // EDIT_PLACE: the caller fills in the beacon's current position
    if (!edit_copy(buf, buf_size, src)) buf[0] = 0;
}

edit_status_t edit_insert(edit_field_t f, char* buf, size_t buf_size, char ch) {
    if (ch < 32 || ch > 126) return EDIT_BAD_CHAR;
    size_t len = strlen(buf);
    size_t max = edit_max_len(f);
    if (max > buf_size - 1) max = buf_size - 1;
    if (len >= max) return EDIT_FULL;
    buf[len]     = ch;
    buf[len + 1] = 0;
    return EDIT_OK;
}

void edit_backspace(char* buf) {
    size_t len = strlen(buf);
    if (len) buf[len - 1] = 0;
}

edit_status_t edit_commit(edit_field_t f, const char* buf, settings_t* s, cpc_rgb_t* colour) {
    size_t len = strlen(buf);
    if (len > edit_max_len(f)) return EDIT_TOO_LONG;
    switch (f) {
        case EDIT_VENUE:
            if (!len) return EDIT_EMPTY;
            return edit_copy(s->venue_id, sizeof(s->venue_id), buf) ? EDIT_OK : EDIT_TOO_LONG;
        case EDIT_PASS:
            if (len < EDIT_PASS_MIN) return EDIT_TOO_SHORT;
            return edit_copy(s->passphrase, sizeof(s->passphrase), buf) ? EDIT_OK : EDIT_TOO_LONG;
        case EDIT_ZONE: {  // the beacon's own position (0.3.0: a grid label, or empty = not placed)
            char z[CPC_ZONE_LEN];
            if (edit_parse_position(buf, z) != EDIT_OK) return EDIT_BAD_ZONE;
            cpc_position_t p = {.version = s->pos_version};
            memcpy(p.zone, s->zone, CPC_ZONE_LEN);
            cpc_position_apply(&p, p.version, z);  // based on its own current version: always applies or unchanged
            memcpy(s->zone, p.zone, CPC_ZONE_LEN);
            s->zone[CPC_ZONE_LEN] = 0;
            s->pos_version        = p.version;
            return EDIT_OK;
        }
        case EDIT_PLACE: {  // checked here, carried out by the role code (not a setting)
            char z[CPC_ZONE_LEN];
            return edit_parse_position(buf, z);
        }
        case EDIT_NICK:  // may be empty: anonymous
            return edit_copy(s->nickname, sizeof(s->nickname), buf) ? EDIT_OK : EDIT_TOO_LONG;
        case EDIT_HEX:
            return cpc_parse_hex(buf, colour) ? EDIT_OK : EDIT_BAD_COLOUR;
        default: return EDIT_OK;
    }
}

const char* edit_status_text(edit_status_t st, edit_field_t f, char* out, size_t out_size) {
    switch (st) {
        case EDIT_FULL:
        case EDIT_TOO_LONG: snprintf(out, out_size, "maximum %u characters", (unsigned)edit_max_len(f)); break;
        case EDIT_BAD_CHAR: snprintf(out, out_size, "only letters, digits and symbols"); break;
        case EDIT_EMPTY: snprintf(out, out_size, "this cannot be empty"); break;
        case EDIT_TOO_SHORT: snprintf(out, out_size, "passphrase: at least %d characters", EDIT_PASS_MIN); break;
        case EDIT_BAD_COLOUR: snprintf(out, out_size, "not a colour: use #RRGGBB"); break;
        case EDIT_BAD_ZONE: snprintf(out, out_size, "not a grid position: use e.g. D3 or AA12"); break;
        default: snprintf(out, out_size, "ok"); break;
    }
    return out;
}

// ---------------------------------------------------------------- beacon position (CPP 0.3.0)
edit_status_t edit_parse_position(const char* buf, char zone[CPC_ZONE_LEN]) {
    memset(zone, 0, CPC_ZONE_LEN);
    if (!buf[0]) return EDIT_OK;  // empty: remove from the grid
    if (!cpc_zone_label_valid(buf)) return EDIT_BAD_ZONE;
    cpc_zone_set(zone, buf);  // upper case, NUL-padded
    return EDIT_OK;
}

void settings_upgrade_v1(settings_t* s) {
    s->zone[CPC_ZONE_LEN] = 0;
    if (strcmp(s->zone, "D2") == 0) {
        memset(s->zone, 0, sizeof(s->zone));  // the old default: not a real placement
        s->pos_version = 0;
    } else {
        s->pos_version = s->zone[0] ? 1 : 0;
    }
}

uint32_t edit_position_taken(const list_entry_t* list, int n, uint32_t own, const char zone[CPC_ZONE_LEN]) {
    if (!cpc_zone_placed(zone)) return 0;  // "not placed" is never taken
    for (int i = 0; i < n; i++) {
        char z[CPC_ZONE_LEN];
        cpc_zone_set(z, list[i].zone);
        if (list[i].beacon_id != own && cpc_zone_eq(z, zone)) return list[i].beacon_id;
    }
    return 0;
}
