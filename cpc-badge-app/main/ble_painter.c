// Painter role: BLE central. Scans for CPC beacons of this venue, picks one (auto / manual / preferred, with
// RSSI smoothing, dwell and hysteresis from the core), connects, authenticates, fetches the zone canvas and
// sends drawing events. Pixels stay "pending" (marked on screen) until the beacon acknowledges them.
//
// All GATT steps run in one task, one at a time: each call starts a NimBLE procedure and waits for its
// callback on a semaphore. NimBLE callbacks only copy results and give the semaphore.
#include <stdio.h>
#include <string.h>
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "host/ble_hs.h"

#include "app.h"
#include "ble.h"
#include "catchup.h"
#include "store.h"

static const char* TAG = "cpc-painter";

static const ble_uuid128_t u_svc = CPC_UUID128(CPC_UUID_SERVICE), u_info = CPC_UUID128(CPC_UUID_INFO),
                           u_chal = CPC_UUID128(CPC_UUID_CHALLENGE), u_auth = CPC_UUID128(CPC_UUID_AUTH),
                           u_snap = CPC_UUID128(CPC_UUID_SNAPSHOT), u_event = CPC_UUID128(CPC_UUID_EVENT),
                           u_notify = CPC_UUID128(CPC_UUID_NOTIFY), u_pos = CPC_UUID128(CPC_UUID_POSITION);

// ---- state shared with NimBLE callbacks ----
static SemaphoreHandle_t op_sem, conn_sem;
static volatile int      op_status, conn_status;
static uint8_t           op_buf[256];
static uint16_t          op_len;
static uint16_t          svc_start, svc_end;
static uint16_t          h_info, h_chal, h_auth, h_snap, h_event, h_notify, h_pos;  // h_pos: 0 on a 1.0 beacon
static volatile bool     synced, scanning, connected;
static volatile uint16_t conn_handle = BLE_HS_CONN_HANDLE_NONE;

// ---- painter state (under app_lock) ----
static cpc_selector_t sel;
typedef struct {
    uint32_t   beacon_id;
    ble_addr_t addr;
} addr_entry_t;
static addr_entry_t   addrs[CPC_MAX_BEACONS];
static uint32_t       manual_choice;
static uint8_t        device_key[32], session_key[32];
static uint32_t       boot_nonce, counter;
static volatile bool  need_resync, need_auth;
static uint32_t       auth_renew_ms;
static bool           view_dirty;
static cpc_canvas_t*  snap;  // snapshot being fetched (PSRAM)
static catchup_t*     keep;  // pixels that arrive during loading (PSRAM)
static bool           place_req;                  // a placement to send to the connected beacon (0.3.0)
static char           place_zone[CPC_ZONE_LEN];

static uint32_t now_ms(void) { return (uint32_t)(esp_timer_get_time() / 1000); }

static void set_link(link_t l, bool authorized) {
    app_lock();
    app.link       = l;
    app.authorized = authorized;
    if (l != LINK_CONNECTED) {
        app.beacon_trusted  = false;
        app.pobs.unplaced   = false;
        app.place_supported = false;
    }
    app_unlock();
}

// ---------------------------------------------------------------- NimBLE callbacks
static void op_done(int status) {
    op_status = status;
    xSemaphoreGive(op_sem);
}

static int on_svc(uint16_t ch, const struct ble_gatt_error* err, const struct ble_gatt_svc* svc, void* arg) {
    if (err->status == 0 && svc) {
        svc_start = svc->start_handle;
        svc_end   = svc->end_handle;
    } else {
        op_done(err->status == BLE_HS_EDONE ? (svc_start ? 0 : BLE_HS_ENOENT) : err->status);
    }
    return 0;
}

static int on_chr(uint16_t ch, const struct ble_gatt_error* err, const struct ble_gatt_chr* chr, void* arg) {
    if (err->status == 0 && chr) {
        const ble_uuid_t* u = &chr->uuid.u;
        if (ble_uuid_cmp(u, &u_info.u) == 0) h_info = chr->val_handle;
        else if (ble_uuid_cmp(u, &u_chal.u) == 0) h_chal = chr->val_handle;
        else if (ble_uuid_cmp(u, &u_auth.u) == 0) h_auth = chr->val_handle;
        else if (ble_uuid_cmp(u, &u_snap.u) == 0) h_snap = chr->val_handle;
        else if (ble_uuid_cmp(u, &u_event.u) == 0) h_event = chr->val_handle;
        else if (ble_uuid_cmp(u, &u_notify.u) == 0) h_notify = chr->val_handle;
        else if (ble_uuid_cmp(u, &u_pos.u) == 0) h_pos = chr->val_handle;
    } else {
        op_done(err->status == BLE_HS_EDONE ? 0 : err->status);
    }
    return 0;
}

static int on_read(uint16_t ch, const struct ble_gatt_error* err, struct ble_gatt_attr* attr, void* arg) {
    if (err->status == 0 && attr) {
        op_len = 0;
        ble_hs_mbuf_to_flat(attr->om, op_buf, sizeof(op_buf), &op_len);
    }
    op_done(err->status);
    return 0;
}

static int on_write(uint16_t ch, const struct ble_gatt_error* err, struct ble_gatt_attr* attr, void* arg) {
    op_done(err->status);
    return 0;
}

static int on_mtu(uint16_t ch, const struct ble_gatt_error* err, uint16_t mtu, void* arg) {
    ESP_LOGI(TAG, "MTU %u", mtu);
    op_done(err->status);
    return 0;
}

// The beacon's sequence numbers come in order on one link; a gap means we missed something: resync.
// Returns false for a change the current picture already contains (older than the snapshot).
static bool track_seq(uint32_t seq) {
    if (seq <= app.last_seq) return false;
    if (seq != app.last_seq + 1) need_resync = true;
    app.last_seq = seq;
    return true;
}

// A pixel the beacon accepted. While a canvas loads it is kept for the end of the loading (catchup.h) and only
// shown; otherwise it is applied in order.
static void accepted_pixel(uint32_t seq, uint16_t x, uint16_t y, cpc_rgb_t rgb) {
    if (keep->active) {
        catchup_add(keep, seq, x, y, rgb);
        cpc_canvas_set(&app.view, x, y, rgb);
    } else if (track_seq(seq)) {
        cpc_canvas_set(&app.view, x, y, rgb);
        view_dirty = true;
    }
}

static void handle_notify(const uint8_t* d, uint16_t len) {
    app_lock();
    if (d[0] == CPC_N_ACK && len == CPC_N_ACK_LEN) {
        uint64_t id     = cpc_get64(d + 1);
        uint32_t seq    = cpc_get32(d + 9);
        uint8_t  status = d[13];
        for (int i = 0; i < PENDING_MAX; i++) {
            pending_t* p = &app.pending[i];
            if (!p->used || p->event_id != id) continue;
            if (status == CPC_ACCEPTED || status == CPC_DUPLICATE) {
                // DUPLICATE: accepted earlier, with this sequence number (its first answer got lost)
                accepted_pixel(seq, p->x, p->y, p->op == CPC_OP_ERASE ? CPC_BACKGROUND : p->rgb);
                if (status == CPC_ACCEPTED) app.accepted++;
                p->used    = false;
                view_dirty = true;
            } else if (status == CPC_REJ_UNAUTH) {
                p->sent_ms = 0;  // keep it; send again after authenticating
                need_auth  = true;
            } else {
                p->used = false;  // rejected for good: the beacon's pixel stays
                app.rejected++;
                app_message("beacon rejected a pixel (%d)", status);
            }
            break;
        }
    } else if (d[0] == CPC_N_POS && len == CPC_N_POS_LEN) {  // the beacon's answer to our placement (0.3.0)
        cpc_pos_status_t st;
        cpc_position_t   p;
        if (cpc_pos_result_decode(d, len, &st, &p)) {
            app.place = p;
            char z[CPC_ZONE_LEN + 1];
            cpc_zone_str(p.zone, z);
            const char* where = z[0] ? z : "not placed";
            switch (st) {
                case CPC_POS_APPLIED: app_message("beacon placed: %s (it reconnects now)", where); break;
                case CPC_POS_UNCHANGED: app_message("beacon was already there: %s", where); break;
                case CPC_POS_STALE: app_message("someone placed it meanwhile: now %s. Check, then try again", where); break;
                case CPC_POS_INVALID: app_message("the beacon refused that position"); break;
                default: app_message("not allowed to place this beacon (%d)", st); break;
            }
        }
    } else if (d[0] == CPC_N_PIXEL && len == CPC_N_PIXEL_LEN) {
        accepted_pixel(cpc_get32(d + 1), cpc_get16(d + 5), cpc_get16(d + 7), CPC_RGB(d[9], d[10], d[11]));
    }
    app_unlock();
}

static int conn_event(struct ble_gap_event* ev, void* arg) {
    switch (ev->type) {
        case BLE_GAP_EVENT_CONNECT:
            conn_status = ev->connect.status;
            if (ev->connect.status == 0) {
                conn_handle = ev->connect.conn_handle;
                connected   = true;
            }
            xSemaphoreGive(conn_sem);
            break;
        case BLE_GAP_EVENT_DISCONNECT:
            ESP_LOGI(TAG, "disconnected, reason 0x%x", ev->disconnect.reason);
            connected   = false;
            conn_handle = BLE_HS_CONN_HANDLE_NONE;
            op_done(BLE_HS_ENOTCONN);  // wake a waiting step
            break;
        case BLE_GAP_EVENT_NOTIFY_RX:
            if (ev->notify_rx.attr_handle == h_notify && ev->notify_rx.om) {
                uint8_t  d[32];
                uint16_t len = 0;
                if (ble_hs_mbuf_to_flat(ev->notify_rx.om, d, sizeof(d), &len) == 0 && len > 0) handle_notify(d, len);
            }
            break;
        case BLE_GAP_EVENT_MTU: ESP_LOGI(TAG, "MTU now %u", ev->mtu.value); break;
        default: break;
    }
    return 0;
}

static int scan_event(struct ble_gap_event* ev, void* arg) {
    if (ev->type == BLE_GAP_EVENT_DISC) {
        struct ble_hs_adv_fields f;
        cpc_adv_t                adv;
        if (ble_hs_adv_parse_fields(&f, ev->disc.data, ev->disc.length_data) != 0) return 0;
        if (!f.mfg_data || !cpc_adv_decode(f.mfg_data, f.mfg_data_len, &adv)) return 0;  // not CPC: ignored
        app_lock();
        uint32_t t = now_ms();
        if (adv.venue_token != app.venue_token) {  // a CPC beacon, but another venue ID: say so, never connect
            app.pobs.other_venue_ms = t ? t : 1;
            app_unlock();
            return 0;
        }
        cpc_selector_seen(&sel, &adv, ev->disc.rssi, t);
        int slot = -1;
        for (int i = 0; i < CPC_MAX_BEACONS; i++) {
            if (addrs[i].beacon_id == adv.beacon_id) { slot = i; break; }
            if (slot < 0 && addrs[i].beacon_id == 0) slot = i;
        }
        if (slot < 0) slot = (int)(adv.beacon_id % CPC_MAX_BEACONS);
        addrs[slot].beacon_id = adv.beacon_id;
        addrs[slot].addr      = ev->disc.addr;
        app_unlock();
    } else if (ev->type == BLE_GAP_EVENT_DISC_COMPLETE) {
        scanning = false;
        app_lock();
        app.pobs.scan_active = false;
        app_unlock();
    }
    return 0;
}

static void on_sync(void) {
    synced = true;
}

// Bluetooth goes off: links end with the host. Forget them and wake a waiting step.
static void on_stop(void) {
    synced      = false;
    scanning    = false;
    connected   = false;
    conn_handle = BLE_HS_CONN_HANDLE_NONE;
    app_lock();
    app.pobs.scan_active = false;
    app.pobs.connecting  = false;
    app.pobs.connected   = false;
    app.pobs.authorized  = false;
    app.authorized       = false;
    app.link             = LINK_STARTING;
    app_unlock();
    op_done(BLE_HS_ENOTCONN);
    xSemaphoreGive(conn_sem);
}

// ---------------------------------------------------------------- blocking GATT helpers (painter task only)
static int wait_op(uint32_t ms) {
    if (xSemaphoreTake(op_sem, pdMS_TO_TICKS(ms)) != pdTRUE) return BLE_HS_ETIMEOUT;
    return op_status;
}

static void drain_op(void) { while (xSemaphoreTake(op_sem, 0) == pdTRUE) {} }

static int gread(uint16_t h) {
    drain_op();
    int rc = ble_gattc_read(conn_handle, h, on_read, NULL);
    return rc ? rc : wait_op(4000);
}

static int gwrite(uint16_t h, const void* d, uint16_t len) {
    drain_op();
    int rc = ble_gattc_write_flat(conn_handle, h, d, len, on_write, NULL);
    return rc ? rc : wait_op(4000);
}

static void scan_start(void) {
    if (scanning || !synced || !ble_ready()) return;
    struct ble_gap_disc_params dp = {0};
    dp.passive           = 1;    // everything CPC needs is in the advertisement itself
    dp.filter_duplicates = 0;    // every packet: RSSI smoothing needs them
    dp.itvl              = 80;   // 50 ms
    dp.window            = 48;   // 30 ms: leaves air time for a connection
    int rc               = ble_gap_disc(ble_own_addr_type(), BLE_HS_FOREVER, &dp, scan_event, NULL);
    if (rc == BLE_HS_EALREADY) rc = 0;
    scanning = rc == 0;
    app_lock();
    app.pobs.scan_active = scanning;
    app.pobs.scan_rc     = rc;
    if (rc) app.pobs.scan_fail_ms = now_ms() | 1;
    app_unlock();
    if (rc) ESP_LOGW(TAG, "scan start failed: %d", rc);
}

static void scan_stop(void) {
    if (scanning) ble_gap_disc_cancel();
    scanning = false;
    app_lock();
    app.pobs.scan_active = false;
    app_unlock();
}

// ---------------------------------------------------------------- session steps
static bool authenticate(void) {
    cpc_auth_ctx_t ctx = {.beacon_id = app.beacon_id, .device_id = app.device_id};
    memcpy(ctx.zone, app.zone, CPC_ZONE_LEN);
    if (gread(h_chal) != 0 || op_len != CPC_NONCE_LEN) return false;
    memcpy(ctx.beacon_nonce, op_buf, CPC_NONCE_LEN);
    esp_fill_random(ctx.painter_nonce, CPC_NONCE_LEN);
    uint8_t req[CPC_AUTH_REQ_LEN];
    cpc_auth_request(&ctx, device_key, req);
    if (gwrite(h_auth, req, sizeof(req)) != 0) return false;
    if (gread(h_auth) != 0 || op_len != CPC_AUTH_RESULT_LEN) return false;
    if (op_buf[0] != CPC_ACCEPTED) {
        // The beacon refused us: a different condition from "no beacon heard" (its own diagnosis).
        app_lock();
        app.pobs.reject_ms = now_ms() | 1;
        snprintf(app.reject_reason, sizeof(app.reject_reason), "beacon %08lX refused (code %u)",
                 (unsigned long)app.beacon_id, op_buf[0]);
        app_unlock();
        app_message("not authorized by the beacon: same venue ID and passphrase on both badges?");
        return false;
    }
    uint8_t proof[CPC_AUTH_PROOF_LEN];
    cpc_auth_beacon_proof(&ctx, device_key, proof);
    if (!cpc_ct_equal(proof, op_buf + 3, CPC_AUTH_PROOF_LEN)) {
        app_message("beacon failed its proof: not trusted");
        return false;
    }
    uint16_t ttl = cpc_get16(op_buf + 1);
    app_lock();
    cpc_session_key(&ctx, device_key, session_key);
    auth_renew_ms      = now_ms() + (ttl > 60 ? ttl - 30 : ttl) * 1000u;
    app.authorized     = true;
    app.beacon_trusted = true;
    app.pobs.reject_ms = 0;
    need_auth          = false;
    for (int i = 0; i < PENDING_MAX; i++) app.pending[i].sent_ms = 0;  // new session: resend what is open
    app_unlock();
    return true;
}

// Reads the zone metadata; returns false if this is not a compatible beacon of our venue.
static bool read_info(uint32_t* head_seq) {
    if (gread(h_info) != 0 || op_len != CPC_INFO_LEN) return false;
    if (cpc_get32(op_buf + 2) != app.venue_token) {
        app_message("this beacon belongs to another venue");
        return false;
    }
    // everything must fit the canvas format of its advertisement (0.4.0)
    if (op_buf[0] != app.fmt->proto_major || cpc_get16(op_buf + 6) != app.fmt->config_version ||
        cpc_get16(op_buf + 12) != app.fmt->w || cpc_get16(op_buf + 14) != app.fmt->h) {
        app_message("this beacon uses another canvas");
        return false;
    }
    app_lock();
    memcpy(app.zone, op_buf + 8, CPC_ZONE_LEN);
    app.zone[CPC_ZONE_LEN] = 0;
    app.pobs.unplaced      = !cpc_zone_placed(app.zone);  // 0.3.0: connected, but nothing to draw on yet
    app_unlock();
    *head_seq = cpc_get32(op_buf + 20);
    return true;
}

// The beacon's position (0.3.0); a 1.0 beacon has no POSITION characteristic: it cannot be placed from here.
static void read_position(void) {
    cpc_position_t p = {{0}, 0};
    bool           ok = h_pos && gread(h_pos) == 0 && cpc_pos_info_decode(op_buf, op_len, &p);
    app_lock();
    app.place_supported = ok;
    if (ok) {
        app.place = p;
    } else {
        memcpy(app.place.zone, app.zone, CPC_ZONE_LEN);
        app.place.version = 0;
    }
    app_unlock();
}

typedef enum { LOAD_OK = 0, LOAD_AGAIN, LOAD_LOST } load_t;

// One attempt to read the whole canvas. Its last pixels may still be on their way when INFO already counts them
// (notifications travel separately from reads), so those get a moment before the attempt is given up.
#define CATCHUP_WAIT_MS 1500

static load_t load_canvas(uint32_t* head) {
    uint32_t head0, head1;
    if (!read_info(&head0)) return LOAD_LOST;
    cpc_canvas_init(snap, app.fmt->w, app.fmt->h, CPC_BACKGROUND);
    uint16_t off = 0, total = (uint16_t)cpc_canvas_bytes(snap);
    while (off < total) {
        uint8_t o[2];
        cpc_put16(o, off);
        if (gwrite(h_snap, o, 2) != 0 || gread(h_snap) != 0 || op_len < 5) return LOAD_LOST;
        uint16_t n = op_len - 4;
        if (cpc_get16(op_buf) != off || cpc_get16(op_buf + 2) != total || n > total - off) return LOAD_LOST;
        memcpy(snap->px + off, op_buf + 4, n);
        off += n;
    }
    if (!read_info(&head1)) return LOAD_LOST;
    for (uint32_t start = now_ms();;) {
        app_lock();
        catchup_status_t st = catchup_check(keep, head0, head1);
        if (st == CATCHUP_OK) {
            bool gap;
            *head = catchup_apply(keep, snap, head0, &gap);
            memcpy(app.view.px, snap->px, total);
            app.last_seq = *head;
            need_resync  = gap;  // one after head1 was lost: this canvas is good, the next load repairs the rest
            view_dirty   = true;
            catchup_end(keep);  // from here on pixels are applied as they come, in the same lock
            app_unlock();
            return LOAD_OK;
        }
        app_unlock();
        if (st == CATCHUP_FULL || now_ms() - start >= CATCHUP_WAIT_MS) return LOAD_AGAIN;
        if (!connected) return LOAD_LOST;
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

static bool fetch_snapshot(void) {
    if (app.pobs.unplaced) {  // no canvas until the beacon is placed: show an empty one
        app_lock();
        cpc_canvas_init(&app.view, app.fmt->w, app.fmt->h, CPC_BACKGROUND);
        need_resync = false;
        view_dirty  = false;
        app_unlock();
        return true;
    }
    // Others may keep drawing: their pixels are kept while we read and repeated on the result (catchup.h).
    bool ok = false, lost = false;
    for (int attempt = 0; attempt < 3 && !ok && !lost; attempt++) {
        uint32_t head = 0;
        app_lock();
        catchup_begin(keep);
        app_unlock();
        switch (load_canvas(&head)) {
            case LOAD_OK: ok = true; break;
            case LOAD_LOST: lost = true; break;
            case LOAD_AGAIN: ESP_LOGI(TAG, "canvas not complete, loading again"); break;
        }
        if (ok) ESP_LOGI(TAG, "canvas loaded, seq %lu", (unsigned long)head);
    }
    app_lock();
    catchup_end(keep);
    app_unlock();
    return ok;
}

static bool open_session(void) {
    drain_op();
    if (ble_gattc_exchange_mtu(conn_handle, on_mtu, NULL) == 0) wait_op(3000);
    if (ble_att_mtu(conn_handle) < CPC_EVENT_WIRE_SIZE + 3) {
        app_message("BLE MTU too small (%u)", ble_att_mtu(conn_handle));
        return false;
    }
    svc_start = svc_end = 0;
    drain_op();
    if (ble_gattc_disc_svc_by_uuid(conn_handle, &u_svc.u, on_svc, NULL) != 0 || wait_op(4000) != 0) return false;
    h_info = h_chal = h_auth = h_snap = h_event = h_notify = h_pos = 0;
    drain_op();
    if (ble_gattc_disc_all_chrs(conn_handle, svc_start, svc_end, on_chr, NULL) != 0 || wait_op(4000) != 0)
        return false;
    if (!h_info || !h_chal || !h_auth || !h_snap || !h_event || !h_notify) {
        app_message("beacon is missing CPP characteristics");
        return false;
    }
    uint32_t head;
    if (!read_info(&head)) return false;
    if (!authenticate()) return false;
    // notifications on: the CCCD directly follows the value handle in NimBLE's GATT server (our beacon)
    uint8_t on[2] = {1, 0};
    if (gwrite(h_notify + 1, on, 2) != 0) return false;
    read_position();
    // show the cached picture of this zone while the snapshot loads
    app_lock();
    uint32_t cached_seq;
    if (!app.pobs.unplaced && store_load_view(app.venue_token, app.zone, app.fmt, &app.view, &cached_seq)) view_dirty = false;
    app_unlock();
    return fetch_snapshot();
}

static void send_pending(void) {
    uint32_t t = now_ms();
    for (int i = 0; i < PENDING_MAX && connected; i++) {
        uint8_t w[CPC_EVENT_WIRE_SIZE];
        bool    send = false;
        app_lock();
        pending_t* p = &app.pending[i];
        if (p->used && (p->format != app.fmt->format || memcmp(p->zone, app.zone, CPC_ZONE_LEN) != 0)) {
            p->used = false;  // drawn in another zone before a handover: that beacon never confirmed it
            app_message("unconfirmed pixels of the previous zone dropped");
        } else if (p->used && (p->sent_ms == 0 || t - p->sent_ms > 2500)) {
            if (p->tries >= 6) {
                p->used = false;  // gave up: the beacon's pixel stays
                app_message("a pixel was not confirmed and was dropped");
            } else {
                cpc_event_t e = {.proto_major = app.fmt->proto_major, .op = p->op,
                                 .config_version = app.fmt->config_version,
                                 .venue_token = app.venue_token, .event_id = p->event_id, .device_id = app.device_id,
                                 .x = p->x, .y = p->y, .rgb = p->rgb};
                memcpy(e.zone, app.zone, CPC_ZONE_LEN);
                cpc_event_sign(&e, session_key);
                cpc_event_encode(&e, w);
                p->sent_ms = t ? t : 1;
                p->tries++;
                send = true;
            }
        }
        app_unlock();
        if (send && gwrite(h_event, w, sizeof(w)) != 0) return;  // link trouble: try again later
    }
}

static const ble_addr_t* addr_of(uint32_t id) {
    for (int i = 0; i < CPC_MAX_BEACONS; i++)
        if (addrs[i].beacon_id == id) return &addrs[i].addr;
    return NULL;
}

static uint32_t wanted_beacon(cpc_select_mode_t mode) {
    return mode == CPC_SELECT_MANUAL ? manual_choice : mode == CPC_SELECT_PREFERRED ? app.set.preferred_beacon : 0;
}

static void set_obs(bool connecting_, bool connected_, bool authorized_) {
    app_lock();
    app.pobs.connecting = connecting_;
    app.pobs.connected  = connected_;
    app.pobs.authorized = authorized_;
    app_unlock();
}

static void painter_task(void* arg) {
    uint32_t last_save = 0, last_handover = 0;
    for (;;) {
        uint32_t t = now_ms();
        if (!ble_ready()) {  // Bluetooth starting, off or failed: the diagnosis on screen says which
            scanning = false;
            vTaskDelay(pdMS_TO_TICKS(200));
            continue;
        }
        if (!connected) {
            set_obs(false, false, false);
            set_link(LINK_SCANNING, false);
            scan_start();
            app_lock();
            cpc_selector_expire(&sel, t);
            cpc_select_mode_t mode   = (cpc_select_mode_t)app.set.select_mode;
            uint32_t          target = cpc_selector_choose(&sel, mode, wanted_beacon(mode), 0, t);
            ble_addr_t        addr   = {0};
            const ble_addr_t* a      = target ? addr_of(target) : NULL;
            if (a) addr = *a;
            const cpc_beacon_seen_t* seen = target ? cpc_selector_find(&sel, target) : NULL;
            if (seen) {
                memcpy(app.zone, seen->adv.zone, CPC_ZONE_LEN);
                app.zone[CPC_ZONE_LEN] = 0;
                app.rssi               = (int)seen->rssi_ema;
                // The canvas format is the beacon's (0.4.0). Another one than before: nothing of the old canvas is
                // shown or saved as the new one; its waiting pixels are dropped in send_pending.
                const cpc_format_t* f = cpc_format_by_major(seen->adv.proto_major);
                if (f != app.fmt) {
                    app_set_format(&app, f);
                    view_dirty = false;
                }
            }
            app_unlock();
            if (target && a) {
                scan_stop();
                set_link(LINK_CONNECTING, false);
                set_obs(true, false, false);
                app_lock();
                app.beacon_id = target;
                app.last_seq  = 0;
                app_unlock();
                xSemaphoreTake(conn_sem, 0);
                int rc = ble_gap_connect(ble_own_addr_type(), &addr, 6000, NULL, conn_event, NULL);
                if (rc == 0 && xSemaphoreTake(conn_sem, pdMS_TO_TICKS(8000)) == pdTRUE && conn_status == 0 && connected) {
                    set_link(LINK_CONNECTED, false);
                    set_obs(false, true, false);
                    if (!open_session()) {
                        ESP_LOGW(TAG, "session setup failed");
                        ble_gap_terminate(conn_handle, BLE_ERR_REM_USER_CONN_TERM);
                        vTaskDelay(pdMS_TO_TICKS(3000));  // bounded retry, no tight connect loop
                    } else {
                        set_link(LINK_CONNECTED, true);
                        set_obs(false, true, true);
                        scan_start();  // keep listening for handover
                    }
                } else {
                    set_obs(false, false, false);
                    ESP_LOGW(TAG, "connect failed (%d / %d)", rc, conn_status);
                    if (rc == 0) ble_gap_conn_cancel();
                    vTaskDelay(pdMS_TO_TICKS(1500));
                }
            }
            vTaskDelay(pdMS_TO_TICKS(250));
            continue;
        }
        // connected
        if (need_auth || (int32_t)(t - auth_renew_ms) > 0) {
            app_lock();
            app.authorized      = false;
            app.pobs.authorized = false;
            app_unlock();
            if (!authenticate()) {
                ble_gap_terminate(conn_handle, BLE_ERR_REM_USER_CONN_TERM);
                vTaskDelay(pdMS_TO_TICKS(2000));
                continue;
            }
        }
        if (need_resync && !fetch_snapshot()) {
            ble_gap_terminate(conn_handle, BLE_ERR_REM_USER_CONN_TERM);
            continue;
        }
        send_pending();
        bool place = false;
        uint8_t pw[CPC_POS_WRITE_LEN];
        app_lock();
        if (place_req && app.authorized && app.place_supported) {
            cpc_pos_write_t w = {.base_version = app.place.version, .device_id = app.device_id};
            memcpy(w.zone, place_zone, CPC_ZONE_LEN);
            cpc_pos_write_sign(&w, app.beacon_id, session_key);
            cpc_pos_write_encode(&w, pw);
            place = true;
        }
        place_req = false;
        app_unlock();
        if (place && gwrite(h_pos, pw, sizeof(pw)) != 0) app_message("could not send the position: try again");
        if (t - last_handover > 1000) {  // hand over only to a clearly better beacon (hysteresis in the core)
            last_handover = t;
            app_lock();
            cpc_selector_expire(&sel, t);
            cpc_select_mode_t mode = (cpc_select_mode_t)app.set.select_mode;
            uint32_t          best = cpc_selector_choose(&sel, mode, wanted_beacon(mode), app.beacon_id, t);
            const cpc_beacon_seen_t* cur = cpc_selector_find(&sel, app.beacon_id);
            if (cur) app.rssi = (int)cur->rssi_ema;
            app_unlock();
            if (best && best != app.beacon_id) {
                ESP_LOGI(TAG, "handing over to %08lx", (unsigned long)best);
                ble_gap_terminate(conn_handle, BLE_ERR_REM_USER_CONN_TERM);
            }
        }
        if (view_dirty && t - last_save > 5000) {
            last_save = t;
            app_lock();
            view_dirty = false;
            app_unlock();
            store_save_view(app.venue_token, app.zone, app.fmt, &app.view, app.last_seq);
        }
        vTaskDelay(pdMS_TO_TICKS(40));
    }
}

// ---------------------------------------------------------------- API for the UI
void painter_start(void) {
    op_sem   = xSemaphoreCreateBinary();
    conn_sem = xSemaphoreCreateBinary();
    snap     = heap_caps_calloc(1, sizeof(cpc_canvas_t), MALLOC_CAP_SPIRAM);
    keep     = heap_caps_calloc(1, sizeof(catchup_t), MALLOC_CAP_SPIRAM);
    if (!snap || !keep) {
        app_message("out of memory");
        set_link(LINK_NO_RADIO, false);
        return;
    }
    boot_nonce = esp_random();
    uint8_t venue_secret[32];
    cpc_venue_secret(app.set.passphrase, venue_secret);
    cpc_device_key(venue_secret, app.device_id, device_key);  // this badge's individual key
    memset(venue_secret, 0, sizeof(venue_secret));
    cpc_selector_init(&sel, app.venue_token);
    const ble_role_t r = {.on_sync = on_sync, .on_stop = on_stop};
    xTaskCreatePinnedToCore(painter_task, "cpc-painter", 6144, NULL, 5, NULL, 1);
    ble_set_role(&r);  // Bluetooth already on (switched on before the role): scanning starts now
    app_lock();
    bt_power_t p = app.bt.power;
    bool pending = app.bt.pending;
    app_unlock();
    if (!pending && (p == BT_OFF || p == BT_FAILED)) ble_request(true);  // a painter needs Bluetooth: switch it on
}

void painter_paint(int x, int y, cpc_rgb_t rgb, uint8_t op) {
    app_lock();
    if (app.authorized && app.pobs.unplaced) {
        app_message("%s", painter_diag_hint(PD_UNPLACED));
        app_unlock();
        return;
    }
    if (!app.authorized) {
        // say what is actually missing (Bluetooth, scanner, no beacon, refused, connecting...)
        painter_diag_t d = painter_diagnose(&app.bt, &app.pobs, now_ms());
        app_message("%s", d == PD_BEACON_DETECTED && app.detect_hint[0] ? app.detect_hint : painter_diag_hint(d));
        app_unlock();
        return;
    }
    if (!cpc_canvas_in_bounds(&app.view, x, y)) {  // the canvas format changed since the key was pressed
        app_unlock();
        return;
    }
    // one pending entry per cell is enough: a newer colour replaces an unsent one
    pending_t* slot = NULL;
    for (int i = 0; i < PENDING_MAX; i++) {
        pending_t* p = &app.pending[i];
        if (p->used && p->format == app.fmt->format && p->x == x && p->y == y && p->sent_ms == 0) { slot = p; break; }
    }
    for (int i = 0; i < PENDING_MAX && !slot; i++)
        if (!app.pending[i].used) slot = &app.pending[i];
    if (!slot) {
        app_message("waiting for the beacon...");
        app_unlock();
        return;
    }
    *slot = (pending_t){.used = true, .format = app.fmt->format, .event_id = ((uint64_t)boot_nonce << 32) | ++counter, .x = (uint16_t)x,
                        .y = (uint16_t)y, .op = op, .rgb = rgb};
    memcpy(slot->zone, app.zone, CPC_ZONE_LEN);
    app_unlock();
}

void painter_resync(void) { need_resync = true; }

bool painter_place(const char zone[CPC_ZONE_LEN]) {
    app_lock();
    bool ok = connected && app.authorized && app.place_supported;
    if (ok) {
        memcpy(place_zone, zone, CPC_ZONE_LEN);
        place_req = true;
    }
    app_unlock();
    return ok;
}

void painter_choose(uint32_t beacon_id) {
    app_lock();
    manual_choice = beacon_id;
    app_unlock();
    if (connected && beacon_id != app.beacon_id) ble_gap_terminate(conn_handle, BLE_ERR_REM_USER_CONN_TERM);
}

void painter_tick(uint32_t now) {
    app_lock();
    const cpc_beacon_seen_t* l[LIST_MAX];
    int                      n = cpc_selector_list(&sel, l, LIST_MAX);
    for (int i = 0; i < n; i++) {
        app_list[i].beacon_id = l[i]->adv.beacon_id;
        cpc_zone_str(l[i]->adv.zone, app_list[i].zone);
        app_list[i].rssi   = (int)l[i]->rssi_ema;
        app_list[i].format = cpc_format_by_major(l[i]->adv.proto_major)->format;
    }
    app_list_n = n;
    // what the diagnosis needs: beacons of this venue heard, and why the best one is not connected (yet)
    app.pobs.heard     = n;
    app.pobs.best_rssi = n ? (int)l[0]->rssi_ema : 0;
    app.detect_hint[0] = 0;
    if (n && !connected) {
        const cpc_beacon_seen_t* b = l[0];
        if (app.set.select_mode == CPC_SELECT_MANUAL && !manual_choice)
            snprintf(app.detect_hint, sizeof(app.detect_hint), "manual selection: Esc > Beacon > Choose beacon");
        else if (b->rssi_ema < sel.min_rssi)
            snprintf(app.detect_hint, sizeof(app.detect_hint), "signal too weak: %d dBm (needs %d)", (int)b->rssi_ema,
                     (int)sel.min_rssi);
        else if (now - b->first_seen_ms < sel.dwell_ms)
            snprintf(app.detect_hint, sizeof(app.detect_hint), "heard just now: connecting in a moment");
        else if (!cpc_zone_placed(b->adv.zone))
            snprintf(app.detect_hint, sizeof(app.detect_hint), "beacon not placed: Esc > Beacon > Choose beacon");
        else if (!(b->adv.flags & CPC_ADV_FLAG_OPEN))
            snprintf(app.detect_hint, sizeof(app.detect_hint), "beacon is not accepting painters");
    }
    static uint32_t last_hint;
    if (app.set.select_mode == CPC_SELECT_MANUAL && !manual_choice && !connected && now - last_hint > 5000) {
        last_hint = now;
        app_message("manual mode: Esc > Beacon > Choose beacon");
    }
    app_unlock();
}
