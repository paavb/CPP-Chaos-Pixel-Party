// Desktop tests for the CPC core. Build and run: make -C cpc-core test
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "cpc/cpc.h"

static int fails, checks;
#define CHECK(c)                                                         \
    do {                                                                 \
        checks++;                                                        \
        if (!(c)) {                                                      \
            fails++;                                                     \
            printf("FAIL %s:%d: %s\n", __FILE__, __LINE__, #c);          \
        }                                                                \
    } while (0)

static void hex(const uint8_t* d, size_t n, char* out) {
    for (size_t i = 0; i < n; i++) sprintf(out + 2 * i, "%02x", d[i]);
}

static void test_crypto(void) {
    uint8_t h[32];
    char    s[65];
    cpc_sha256((const uint8_t*)"abc", 3, h);
    hex(h, 32, s);
    CHECK(strcmp(s, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad") == 0);
    cpc_sha256((const uint8_t*)"", 0, h);
    hex(h, 32, s);
    CHECK(strcmp(s, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855") == 0);
    // 1,000,000 x 'a' crosses many blocks
    static uint8_t a[1000000];
    memset(a, 'a', sizeof(a));
    cpc_sha256(a, sizeof(a), h);
    hex(h, 32, s);
    CHECK(strcmp(s, "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0") == 0);
    // RFC 4231 test case 2
    const char* msg = "what do ya want for nothing?";
    cpc_hmac_sha256((const uint8_t*)"Jefe", 4, (const uint8_t*)msg, strlen(msg), h);
    hex(h, 32, s);
    CHECK(strcmp(s, "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843") == 0);
    // RFC 4231 test case 6 (key longer than the block)
    uint8_t key[131];
    memset(key, 0xaa, sizeof(key));
    const char* m6 = "Test Using Larger Than Block-Size Key - Hash Key First";
    cpc_hmac_sha256(key, sizeof(key), (const uint8_t*)m6, strlen(m6), h);
    hex(h, 32, s);
    CHECK(strcmp(s, "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54") == 0);
    CHECK(cpc_crc32((const uint8_t*)"123456789", 9) == 0xCBF43926u);
}

static void test_colours(void) {
    cpc_rgb_t c;
    CHECK(cpc_parse_hex("#12aBef", &c) && c == 0x12ABEF);
    CHECK(cpc_parse_hex("FF0080", &c) && c == 0xFF0080);
    CHECK(!cpc_parse_hex("#12345", &c));
    CHECK(!cpc_parse_hex("#1234567", &c));
    CHECK(!cpc_parse_hex("#GG0000", &c));
    CHECK(!cpc_parse_hex(NULL, &c));
    char s[8];
    cpc_format_hex(0x0A0B0C, s);
    CHECK(strcmp(s, "#0A0B0C") == 0);
    cpc_rgb_t p[CPC_PALETTE_SIZE];
    cpc_palette_default(p);
    CHECK(p[0] == 0xFF0000);                       // starts at red
    CHECK(p[CPC_PALETTE_SIZE - 1] == 0x000000);    // ends at black
    int distinct = 1;
    for (int i = 0; i < CPC_PALETTE_SIZE; i++)
        for (int j = i + 1; j < CPC_PALETTE_SIZE; j++)
            if (p[i] == p[j]) distinct = 0;
    CHECK(distinct);
    CHECK(cpc_rgb_to_565(0xFFFFFF) == 0xFFFF && cpc_rgb_to_565(0xFF0000) == 0xF800);
}

static cpc_event_t mk(uint64_t id, int x, int y, cpc_rgb_t rgb) {
    cpc_event_t e = {0};
    e.proto_major = CPC_PROTO_MAJOR;
    e.op          = CPC_OP_PAINT;
    e.config_version = 1;
    e.venue_token = cpc_venue_token("home");
    cpc_zone_set(e.zone, "d2");
    e.event_id  = id;
    e.device_id = 0x11223344;
    e.x         = (uint16_t)x;
    e.y         = (uint16_t)y;
    e.rgb       = rgb;
    return e;
}

static void test_events_and_authority(void) {
    static cpc_authority_t a, b;
    cpc_authority_init(&a, "D2", cpc_venue_token("home"), 1, 40, 36);
    CHECK(a.canvas.w == 40 && a.canvas.h == 36);
    CHECK(cpc_canvas_get(&a.canvas, 0, 0) == CPC_BACKGROUND);

    // wire round trip with a custom (non-palette) colour
    cpc_event_t e = mk(0xABCDEF0100000001ull, 3, 4, 0x123456), d;
    uint8_t     key[32];
    memset(key, 7, 32);
    cpc_event_sign(&e, key);
    uint8_t w[CPC_EVENT_WIRE_SIZE];
    cpc_event_encode(&e, w);
    CHECK(cpc_event_decode(w, sizeof(w), &d));
    CHECK(d.rgb == 0x123456 && d.x == 3 && d.y == 4 && d.event_id == e.event_id && cpc_zone_eq(d.zone, e.zone));
    CHECK(cpc_event_verify(&d, key));
    d.seq = 99;  // the beacon's sequence number is not covered by the MAC
    CHECK(cpc_event_verify(&d, key));
    d.rgb ^= 1;  // tampering is
    CHECK(!cpc_event_verify(&d, key));
    CHECK(!cpc_event_decode(w, sizeof(w) - 1, &d));
    w[1] = 9;  // unknown op
    CHECK(!cpc_event_decode(w, sizeof(w), &d));

    uint32_t seq = 0;
    CHECK(cpc_authority_apply(&a, &e, &seq) == CPC_ACCEPTED && seq == 1);
    CHECK(cpc_canvas_get(&a.canvas, 3, 4) == 0x123456);
    // replaying the same event does not apply twice and keeps its sequence number
    cpc_event_t later = mk(0xABCDEF0100000002ull, 3, 4, 0x00FF00);
    CHECK(cpc_authority_apply(&a, &later, &seq) == CPC_ACCEPTED && seq == 2);
    CHECK(cpc_authority_apply(&a, &e, &seq) == CPC_DUPLICATE && seq == 1);
    CHECK(cpc_canvas_get(&a.canvas, 3, 4) == 0x00FF00);  // the duplicate did not paint over the later pixel
    CHECK(a.head_seq == 2);

    // invalid input
    cpc_event_t bad = mk(10, 40, 0, 0);
    CHECK(cpc_authority_apply(&a, &bad, &seq) == CPC_REJ_BOUNDS);
    bad = mk(11, 0, 36, 0);
    CHECK(cpc_authority_apply(&a, &bad, &seq) == CPC_REJ_BOUNDS);
    bad = mk(12, 0, 0, 0);
    cpc_zone_set(bad.zone, "B3");
    CHECK(cpc_authority_apply(&a, &bad, &seq) == CPC_REJ_ZONE);
    bad = mk(13, 0, 0, 0);
    bad.config_version = 2;
    CHECK(cpc_authority_apply(&a, &bad, &seq) == CPC_REJ_ZONE);
    bad = mk(14, 0, 0, 0);
    bad.op = 7;
    CHECK(cpc_authority_apply(&a, &bad, &seq) == CPC_REJ_MALFORMED);
    CHECK(a.head_seq == 2);  // rejected events take no sequence number

    // erase paints the background
    cpc_event_t er = mk(20, 3, 4, 0);
    er.op = CPC_OP_ERASE;
    CHECK(cpc_authority_apply(&a, &er, &seq) == CPC_ACCEPTED);
    CHECK(cpc_canvas_get(&a.canvas, 3, 4) == CPC_BACKGROUND);
    cpc_event_t c2 = mk(21, 39, 35, 0xFEDCBA);
    cpc_authority_apply(&a, &c2, &seq);

    // persistence: save, load, custom colours and duplicate memory survive
    static uint8_t blob[64 * 1024];
    size_t         n = cpc_authority_save(&a, blob, sizeof(blob));
    CHECK(n == cpc_authority_save_size(&a) && n > 0);
    CHECK(cpc_authority_load(&b, blob, n));
    CHECK(cpc_canvas_get(&b.canvas, 39, 35) == 0xFEDCBA);
    CHECK(b.head_seq == a.head_seq && cpc_zone_eq(b.zone, a.zone));
    CHECK(cpc_authority_apply(&b, &e, &seq) == CPC_DUPLICATE && seq == 1);
    CHECK(memcmp(b.canvas.px, a.canvas.px, cpc_canvas_bytes(&a.canvas)) == 0);
    // corruption is detected
    blob[40] ^= 0x55;
    CHECK(!cpc_authority_load(&b, blob, n));
    blob[40] ^= 0x55;
    CHECK(!cpc_authority_load(&b, blob, n - 1));
    CHECK(cpc_authority_save(&a, blob, 10) == 0);

    // replay of the beacon's log after a restart: snapshot at seq 2, log holds seq 1..4
    {
        static cpc_authority_t live, restored;
        cpc_authority_init(&live, "D2", cpc_venue_token("home"), 1, 40, 36);
        cpc_event_t logv[4];
        for (int i = 0; i < 4; i++) {
            logv[i] = mk(5000 + i, i, i, 0x010101u * (uint32_t)(i + 1));
            CHECK(cpc_authority_apply(&live, &logv[i], &logv[i].seq) == CPC_ACCEPTED);
            if (i == 1) {
                size_t sn = cpc_authority_save(&live, blob, sizeof(blob));
                CHECK(cpc_authority_load(&restored, blob, sn));
            }
        }
        int applied = 0;
        for (int pass = 0; pass < 2; pass++)  // twice: the second pass must change nothing
            for (int i = 0; i < 4; i++) applied += cpc_authority_replay(&restored, &logv[i]);
        CHECK(applied == 2);
        CHECK(restored.head_seq == 4 && memcmp(restored.canvas.px, live.canvas.px, cpc_canvas_bytes(&live.canvas)) == 0);
        CHECK(cpc_authority_apply(&restored, &logv[3], &seq) == CPC_DUPLICATE && seq == 4);  // dedup memory restored too
        cpc_event_t gap = mk(6000, 1, 1, 0);
        gap.seq         = 9;
        CHECK(!cpc_authority_replay(&restored, &gap));  // a gap is never filled with a later event
    }

    // the duplicate ring wraps: many events, then the oldest is forgotten but recent ones are not
    cpc_authority_init(&a, "D2", cpc_venue_token("home"), 1, 8, 8);
    for (int i = 0; i < CPC_RECENT_IDS + 10; i++) {
        cpc_event_t x = mk(1000 + i, i % 8, (i / 8) % 8, (cpc_rgb_t)i);
        CHECK(cpc_authority_apply(&a, &x, &seq) == CPC_ACCEPTED);
    }
    cpc_event_t recent = mk(1000 + CPC_RECENT_IDS + 5, 0, 0, 0);
    CHECK(cpc_authority_apply(&a, &recent, &seq) == CPC_DUPLICATE);
    CHECK(a.recent_count == CPC_RECENT_IDS);

    // configurable dimensions
    cpc_canvas_t cv;
    CHECK(cpc_canvas_init(&cv, 64, 64, 0));
    CHECK(!cpc_canvas_init(&cv, 65, 10, 0));
    CHECK(!cpc_canvas_init(&cv, 0, 10, 0));
}

static void test_auth(void) {
    uint8_t secret[32], other[32], dk[32], dk_beacon[32];
    cpc_venue_secret("cpc-home", secret);
    cpc_venue_secret("not-it", other);
    cpc_auth_ctx_t ctx = {.beacon_id = 0xBEEF0001, .device_id = 0x1234};
    cpc_zone_set(ctx.zone, "D2");
    for (int i = 0; i < CPC_NONCE_LEN; i++) {
        ctx.beacon_nonce[i]  = (uint8_t)i;
        ctx.painter_nonce[i] = (uint8_t)(100 + i);
    }
    cpc_device_key(secret, ctx.device_id, dk);
    uint8_t req[CPC_AUTH_REQ_LEN];
    cpc_auth_request(&ctx, dk, req);

    // beacon side: parse, derive the key from the claimed device id, check
    cpc_auth_ctx_t b = ctx;
    uint8_t        mac[32];
    memset(b.painter_nonce, 0, CPC_NONCE_LEN);
    b.device_id = 0;
    CHECK(cpc_auth_parse(req, sizeof(req), &b.device_id, b.painter_nonce, mac));
    CHECK(b.device_id == 0x1234);
    cpc_device_key(secret, b.device_id, dk_beacon);
    CHECK(cpc_auth_check(&b, dk_beacon, mac));
    // replay against a fresh challenge fails
    cpc_auth_ctx_t fresh = b;
    fresh.beacon_nonce[0] ^= 1;
    CHECK(!cpc_auth_check(&fresh, dk_beacon, mac));
    // another venue secret fails
    uint8_t dk_other[32];
    cpc_device_key(other, b.device_id, dk_other);
    CHECK(!cpc_auth_check(&b, dk_other, mac));
    // a device id swapped in by an attacker fails (keys are individual)
    cpc_auth_ctx_t swapped = b;
    swapped.device_id      = 0x9999;
    uint8_t dk_swapped[32];
    cpc_device_key(secret, swapped.device_id, dk_swapped);
    CHECK(!cpc_auth_check(&swapped, dk_swapped, mac));
    CHECK(memcmp(dk_swapped, dk, 32) != 0);
    // beacon proof and session keys agree on both sides
    uint8_t p1[CPC_AUTH_PROOF_LEN], p2[CPC_AUTH_PROOF_LEN], s1[32], s2[32];
    cpc_auth_beacon_proof(&b, dk_beacon, p1);
    cpc_auth_beacon_proof(&ctx, dk, p2);
    CHECK(memcmp(p1, p2, sizeof(p1)) == 0);
    cpc_session_key(&b, dk_beacon, s1);
    cpc_session_key(&ctx, dk, s2);
    CHECK(memcmp(s1, s2, 32) == 0);
    CHECK(!cpc_auth_parse(req, sizeof(req) - 1, &b.device_id, b.painter_nonce, mac));
}

static void test_discovery(void) {
    cpc_adv_t a = {.proto_major = 1, .proto_minor = 0, .venue_token = 0xA1B2C3D4, .beacon_id = 0x01020304,
                   .flags = CPC_ADV_FLAG_OPEN};
    cpc_zone_set(a.zone, "D2");
    uint8_t m[CPC_ADV_MFG_LEN];
    cpc_adv_encode(&a, m);
    cpc_adv_t d;
    CHECK(cpc_adv_decode(m, sizeof(m), &d) && d.beacon_id == a.beacon_id && cpc_zone_eq(d.zone, a.zone));
    m[2] = 'X';  // unrelated device
    CHECK(!cpc_adv_decode(m, sizeof(m), &d));
    CHECK(!cpc_adv_decode(m, 5, &d));

    cpc_selector_t s;
    cpc_selector_init(&s, 0xA1B2C3D4);
    cpc_adv_t b1 = a, b2 = a, foreign = a;
    b2.beacon_id = 0x0B;
    cpc_zone_set(b2.zone, "B3");
    foreign.venue_token = 1;
    foreign.beacon_id   = 0x77;
    uint32_t t = 1000;
    cpc_selector_seen(&s, &foreign, -30, t);
    CHECK(cpc_selector_find(&s, 0x77) == NULL);  // other venue ignored
    cpc_selector_seen(&s, &b1, -60, t);
    CHECK(cpc_selector_choose(&s, CPC_SELECT_AUTO, 0, 0, t) == 0);  // dwell not over yet
    for (int i = 0; i < 20; i++) {
        t += 100;
        cpc_selector_seen(&s, &b1, -60, t);
        cpc_selector_seen(&s, &b2, -64, t);
    }
    CHECK(cpc_selector_choose(&s, CPC_SELECT_AUTO, 0, 0, t) == b1.beacon_id);
    // b2 a few dB stronger: stay on b1 (hysteresis)
    for (int i = 0; i < 30; i++) {
        t += 100;
        cpc_selector_seen(&s, &b1, -62, t);
        cpc_selector_seen(&s, &b2, -57, t);
    }
    CHECK(cpc_selector_choose(&s, CPC_SELECT_AUTO, 0, b1.beacon_id, t) == b1.beacon_id);
    // b2 much stronger: hand over
    for (int i = 0; i < 40; i++) {
        t += 100;
        cpc_selector_seen(&s, &b1, -85, t);
        cpc_selector_seen(&s, &b2, -50, t);
    }
    CHECK(cpc_selector_choose(&s, CPC_SELECT_AUTO, 0, b1.beacon_id, t) == b2.beacon_id);
    // manual and preferred
    CHECK(cpc_selector_choose(&s, CPC_SELECT_MANUAL, b1.beacon_id, 0, t) == b1.beacon_id);
    CHECK(cpc_selector_choose(&s, CPC_SELECT_PREFERRED, b1.beacon_id, 0, t) == b1.beacon_id);
    // weak below threshold is not eligible automatically
    cpc_selector_t w;
    cpc_selector_init(&w, 0xA1B2C3D4);
    for (int i = 0; i < 30; i++) cpc_selector_seen(&w, &b1, -97, 100u * (uint32_t)i);
    CHECK(cpc_selector_choose(&w, CPC_SELECT_AUTO, 0, 0, 3000) == 0);
    // list sorted strongest first, and expiry
    const cpc_beacon_seen_t* l[4];
    CHECK(cpc_selector_list(&s, l, 4) == 2 && l[0]->adv.beacon_id == b2.beacon_id);
    cpc_selector_expire(&s, t + 10000);
    CHECK(cpc_selector_list(&s, l, 4) == 0);
}

// ---------------------------------------------------------------- beacon position (CPP 0.3.0)
static void zone_of(char z[CPC_ZONE_LEN], const char* s) { cpc_zone_set(z, s); }

static void test_position(void) {
    // grid labels: letters, then a row number
    const char* good[] = {"A1", "D2", "D3", "AA12", "Z99", "b12", "aa1", "ZZ9"};
    const char* bad[]  = {"", "1A", "A", "12", "A0", "A01", "AAA1", "A123", "AA123", "A-1", "A 1", "D2X", "É1", NULL};
    for (size_t i = 0; i < sizeof(good) / sizeof(good[0]); i++) CHECK(cpc_zone_label_valid(good[i]));
    for (size_t i = 0; i < sizeof(bad) / sizeof(bad[0]); i++) CHECK(!cpc_zone_label_valid(bad[i]));

    // a new beacon is not placed: no default position
    cpc_position_t p = {{0}, 0};
    char           z[CPC_ZONE_LEN], none[CPC_ZONE_LEN] = {0};
    CHECK(!cpc_zone_placed(p.zone));

    // place on A1, D3, D2, AA12 in turn; every change raises the version by one
    const char* walk[] = {"A1", "D3", "D2", "AA12"};
    for (uint32_t i = 0; i < 4; i++) {
        zone_of(z, walk[i]);
        CHECK(cpc_position_apply(&p, i, z) == CPC_POS_APPLIED && cpc_zone_eq(p.zone, z) && p.version == i + 1);
    }
    // the same position again (a repeated or duplicated request): unchanged, whatever version it was based on
    CHECK(cpc_position_apply(&p, 4, z) == CPC_POS_UNCHANGED && p.version == 4);
    CHECK(cpc_position_apply(&p, 1, z) == CPC_POS_UNCHANGED && p.version == 4);
    // an older placement (based on version 2) does not overwrite the newer one
    zone_of(z, "B7");
    CHECK(cpc_position_apply(&p, 2, z) == CPC_POS_STALE && p.version == 4);
    char aa12[CPC_ZONE_LEN];
    zone_of(aa12, "AA12");
    CHECK(cpc_zone_eq(p.zone, aa12));
    // two badges at once, both based on version 4: the first wins, the second is stale
    char d5[CPC_ZONE_LEN], e6[CPC_ZONE_LEN];
    zone_of(d5, "D5");
    zone_of(e6, "E6");
    CHECK(cpc_position_apply(&p, 4, d5) == CPC_POS_APPLIED && p.version == 5);
    CHECK(cpc_position_apply(&p, 4, e6) == CPC_POS_STALE && cpc_zone_eq(p.zone, d5));
    // remove from the grid, and again (unchanged)
    CHECK(cpc_position_apply(&p, 5, none) == CPC_POS_APPLIED && !cpc_zone_placed(p.zone) && p.version == 6);
    CHECK(cpc_position_apply(&p, 3, none) == CPC_POS_UNCHANGED && p.version == 6);
    // invalid targets never change anything
    char bogus[CPC_ZONE_LEN] = {'1', 'A', 0, 0}, lower[CPC_ZONE_LEN] = {'d', '3', 0, 0}, junk[CPC_ZONE_LEN] = {'D', '3', 0, 'X'};
    CHECK(cpc_position_apply(&p, 6, bogus) == CPC_POS_INVALID && p.version == 6);
    CHECK(cpc_position_apply(&p, 6, lower) == CPC_POS_INVALID && p.version == 6);
    CHECK(cpc_position_apply(&p, 6, junk) == CPC_POS_INVALID && p.version == 6);

    // POSITION read
    uint8_t        b[CPC_POS_INFO_LEN];
    cpc_position_t q;
    zone_of(p.zone, "D3");
    p.version = 9;
    cpc_pos_info_encode(&p, b);
    CHECK(b[8] == 1 && cpc_pos_info_decode(b, sizeof(b), &q) && cpc_zone_eq(q.zone, p.zone) && q.version == 9);
    CHECK(!cpc_pos_info_decode(b, sizeof(b) - 1, &q));
    b[8] = 0;  // flag says "not placed" but a zone is there
    CHECK(!cpc_pos_info_decode(b, sizeof(b), &q));
    cpc_position_t un = {{0}, 3};
    cpc_pos_info_encode(&un, b);
    CHECK(b[8] == 0 && cpc_pos_info_decode(b, sizeof(b), &q) && !cpc_zone_placed(q.zone) && q.version == 3);

    // POSITION write: signed with the session key, bound to the beacon
    uint8_t         key[32], other[32], w[CPC_POS_WRITE_LEN];
    cpc_pos_write_t pw = {.base_version = 9, .device_id = 0x11223344}, pr;
    for (int i = 0; i < 32; i++) key[i] = (uint8_t)i, other[i] = (uint8_t)(i + 1);
    zone_of(pw.zone, "AA12");
    cpc_pos_write_sign(&pw, 0xBEAC0001, key);
    cpc_pos_write_encode(&pw, w);
    CHECK(cpc_pos_write_decode(w, sizeof(w), &pr) && pr.base_version == 9 && pr.device_id == 0x11223344 &&
          cpc_zone_eq(pr.zone, pw.zone));
    CHECK(cpc_pos_write_verify(&pr, 0xBEAC0001, key));
    CHECK(!cpc_pos_write_verify(&pr, 0xBEAC0002, key));  // another beacon
    CHECK(!cpc_pos_write_verify(&pr, 0xBEAC0001, other));  // another session
    pr.base_version = 10;  // tampered
    CHECK(!cpc_pos_write_verify(&pr, 0xBEAC0001, key));
    CHECK(!cpc_pos_write_decode(w, sizeof(w) + 1, &pr));

    // the answer to the writer
    uint8_t          n[CPC_N_POS_LEN];
    cpc_pos_status_t st;
    cpc_pos_result_encode(CPC_POS_STALE, &p, n);
    CHECK(n[0] == CPC_N_POS && cpc_pos_result_decode(n, sizeof(n), &st, &q) && st == CPC_POS_STALE &&
          cpc_zone_eq(q.zone, p.zone) && q.version == 9);
    n[1] = 99;
    CHECK(!cpc_pos_result_decode(n, sizeof(n), &st, &q));
}

// Two painters and one beacon, through the real wire formats (CPP 0.3.0): what the beacon does with each POSITION
// write, what every badge learns from the advertisement, and that older, repeated, replayed or concurrent requests
// never produce a wrong position. (Desktop simulation: radio timing and NimBLE are not part of it.)
typedef struct {
    uint8_t  key[32];   // session key of this painter's link
    uint32_t device_id;
    cpc_position_t seen;  // what the painter last read (POSITION read or the answer)
} sim_painter_t;

static cpc_pos_status_t sim_write(cpc_position_t* beacon, uint32_t beacon_id, const uint8_t link_key[32],
                                  uint32_t link_device, const uint8_t wire[CPC_POS_WRITE_LEN], sim_painter_t* to) {
    cpc_pos_write_t  w;
    cpc_pos_status_t st;
    if (!cpc_pos_write_decode(wire, CPC_POS_WRITE_LEN, &w)) st = CPC_POS_INVALID;
    else if (w.device_id != link_device || !cpc_pos_write_verify(&w, beacon_id, link_key)) st = CPC_POS_BAD_MAC;
    else st = cpc_position_apply(beacon, w.base_version, w.zone);
    uint8_t n[CPC_N_POS_LEN];
    cpc_pos_result_encode(st, beacon, n);  // the answer travels as a notification
    cpc_pos_status_t got;
    if (to) CHECK(cpc_pos_result_decode(n, sizeof(n), &got, &to->seen) && got == st);
    return st;
}

static void sim_request(sim_painter_t* p, const char* zone, uint32_t beacon_id, uint8_t out[CPC_POS_WRITE_LEN]) {
    cpc_pos_write_t w = {.base_version = p->seen.version, .device_id = p->device_id};
    cpc_zone_set(w.zone, zone);
    cpc_pos_write_sign(&w, beacon_id, p->key);
    cpc_pos_write_encode(&w, out);
}

static void sim_read(const cpc_position_t* beacon, sim_painter_t* p) {
    uint8_t b[CPC_POS_INFO_LEN];
    cpc_pos_info_encode(beacon, b);
    CHECK(cpc_pos_info_decode(b, sizeof(b), &p->seen));
}

// what any badge in range learns from the beacon's advertisement
static void sim_adv(const cpc_position_t* beacon, uint32_t beacon_id, char out[CPC_ZONE_LEN], bool* open) {
    cpc_adv_t a = {.proto_major = CPC_PROTO_MAJOR, .proto_minor = CPC_PROTO_MINOR, .venue_token = 7,
                   .beacon_id = beacon_id, .flags = cpc_zone_placed(beacon->zone) ? CPC_ADV_FLAG_OPEN : 0}, d;
    memcpy(a.zone, beacon->zone, CPC_ZONE_LEN);
    uint8_t m[CPC_ADV_MFG_LEN];
    cpc_adv_encode(&a, m);
    CHECK(cpc_adv_decode(m, sizeof(m), &d));
    memcpy(out, d.zone, CPC_ZONE_LEN);
    *open = (d.flags & CPC_ADV_FLAG_OPEN) != 0;
}

static void test_position_sync(void) {
    const uint32_t bid = 0xBEAC0001;
    cpc_position_t beacon = {{0}, 0};  // new beacon: not placed
    sim_painter_t  A = {.device_id = 0xA}, B = {.device_id = 0xB};
    for (int i = 0; i < 32; i++) A.key[i] = (uint8_t)(i * 3 + 1), B.key[i] = (uint8_t)(i * 5 + 2);
    char z[CPC_ZONE_LEN], d3[CPC_ZONE_LEN], e4[CPC_ZONE_LEN];
    cpc_zone_set(d3, "D3");
    cpc_zone_set(e4, "E4");
    bool open;
    uint8_t w[CPC_POS_WRITE_LEN], old_a[CPC_POS_WRITE_LEN];

    // not placed: advertised as such, not open for drawing (auto selection skips it)
    sim_adv(&beacon, bid, z, &open);
    CHECK(!cpc_zone_placed(z) && !open);

    // badge A places it on D3
    sim_read(&beacon, &A);
    sim_request(&A, "d3", bid, w);
    memcpy(old_a, w, sizeof(w));
    CHECK(sim_write(&beacon, bid, A.key, A.device_id, w, &A) == CPC_POS_APPLIED);
    CHECK(cpc_zone_eq(A.seen.zone, d3) && A.seen.version == 1);
    // badge B learns it from the advertisement, and reads it when it connects
    sim_adv(&beacon, bid, z, &open);
    CHECK(cpc_zone_eq(z, d3) && open);
    sim_read(&beacon, &B);
    CHECK(cpc_zone_eq(B.seen.zone, d3) && B.seen.version == 1);

    // badge B moves it to E4; badge A learns that
    sim_request(&B, "E4", bid, w);
    CHECK(sim_write(&beacon, bid, B.key, B.device_id, w, &B) == CPC_POS_APPLIED && B.seen.version == 2);
    sim_adv(&beacon, bid, z, &open);
    CHECK(cpc_zone_eq(z, e4));
    sim_read(&beacon, &A);
    CHECK(cpc_zone_eq(A.seen.zone, e4) && A.seen.version == 2);

    // A's old message arrives again (retry, or a duplicate): D3 is not restored
    CHECK(sim_write(&beacon, bid, A.key, A.device_id, old_a, NULL) == CPC_POS_STALE && cpc_zone_eq(beacon.zone, e4));
    // B's message twice: the second changes nothing
    CHECK(sim_write(&beacon, bid, B.key, B.device_id, w, NULL) == CPC_POS_UNCHANGED && beacon.version == 2);
    // B's signed message replayed on A's link (another session key / device): refused
    CHECK(sim_write(&beacon, bid, A.key, A.device_id, w, NULL) == CPC_POS_BAD_MAC);
    // the same message sent to another beacon: refused (the signature binds the beacon)
    cpc_position_t other = {{0}, 2};
    CHECK(sim_write(&other, bid + 1, B.key, B.device_id, w, NULL) == CPC_POS_BAD_MAC && !cpc_zone_placed(other.zone));

    // A and B at the same moment, both based on version 2: one wins, the other is told the new position
    uint8_t wa[CPC_POS_WRITE_LEN], wb[CPC_POS_WRITE_LEN];
    sim_read(&beacon, &A);
    sim_read(&beacon, &B);
    sim_request(&A, "A1", bid, wa);
    sim_request(&B, "AA12", bid, wb);
    CHECK(sim_write(&beacon, bid, A.key, A.device_id, wa, &A) == CPC_POS_APPLIED);
    CHECK(sim_write(&beacon, bid, B.key, B.device_id, wb, &B) == CPC_POS_STALE);
    char a1[CPC_ZONE_LEN];
    cpc_zone_set(a1, "A1");
    CHECK(cpc_zone_eq(beacon.zone, a1) && cpc_zone_eq(B.seen.zone, a1) && B.seen.version == 3);
    // B decides again on the new version: now it applies
    sim_request(&B, "AA12", bid, wb);
    CHECK(sim_write(&beacon, bid, B.key, B.device_id, wb, &B) == CPC_POS_APPLIED && beacon.version == 4);

    // restart: the beacon keeps zone and version (as its settings do) and answers exactly as before
    uint8_t saved[CPC_POS_INFO_LEN];
    cpc_pos_info_encode(&beacon, saved);
    cpc_position_t again;
    CHECK(cpc_pos_info_decode(saved, sizeof(saved), &again) && cpc_zone_eq(again.zone, beacon.zone) &&
          again.version == 4);
    CHECK(sim_write(&again, bid, B.key, B.device_id, wb, NULL) == CPC_POS_UNCHANGED);
    CHECK(sim_write(&again, bid, A.key, A.device_id, wa, NULL) == CPC_POS_STALE);

    // removed from the grid: advertised as not placed again, nothing left open for drawing
    sim_read(&again, &A);
    sim_request(&A, "", bid, w);
    CHECK(sim_write(&again, bid, A.key, A.device_id, w, &A) == CPC_POS_APPLIED && !cpc_zone_placed(again.zone));
    sim_adv(&again, bid, z, &open);
    CHECK(!cpc_zone_placed(z) && !open);
}

int main(void) {
    test_crypto();
    test_colours();
    test_events_and_authority();
    test_auth();
    test_discovery();
    test_position();
    test_position_sync();
    printf("%d checks, %d failed\n", checks, fails);
    return fails ? 1 : 0;
}
