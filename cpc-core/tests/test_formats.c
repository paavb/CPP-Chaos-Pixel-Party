// Both canvas formats (CPP 0.4.0) against the shared test files in tests/formats: the table, the Bluetooth
// messages and the drawings. vectors.h is made from those files by make_vectors_h.py.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "cpc/cpc.h"
#include "vectors.h"

#define N(a) (sizeof(a) / sizeof((a)[0]))

static int fails, checks;
#define CHECK(c)                                                \
    do {                                                        \
        checks++;                                               \
        if (!(c)) {                                             \
            fails++;                                            \
            printf("FAIL %s:%d: %s\n", __FILE__, __LINE__, #c); \
        }                                                       \
    } while (0)

static void test_table(void) {
    for (size_t i = 0; i < N(json_formats); i++) {
        const cpc_format_t* f = cpc_format_find((uint8_t)json_formats[i].format);
        CHECK(f && f->w == json_formats[i].w && f->h == json_formats[i].h && f->w * f->h * 3 == json_formats[i].bytes);
        CHECK(f && f->proto_major == json_formats[i].major && f->config_version == json_formats[i].config);
        CHECK(cpc_format_by_major((uint8_t)json_formats[i].major) == f);
        CHECK(cpc_format_by_config((uint16_t)json_formats[i].config) == f);
    }
    int known = 0;
    for (int i = 0; i < 256; i++) known += cpc_format_find((uint8_t)i) != NULL;
    CHECK(known == (int)N(json_formats));  // nothing that the file does not have
    CHECK(!cpc_format_find(0) && !cpc_format_find(3) && !cpc_format_by_major(3) && !cpc_format_by_config(0));
}

static cpc_event_t event(const cpc_format_t* f, uint64_t id, int x, int y, cpc_rgb_t rgb) {
    cpc_event_t e = {.proto_major = f->proto_major, .op = CPC_OP_PAINT, .config_version = f->config_version,
                     .venue_token = cpc_venue_token(V_VENUE), .event_id = id, .device_id = V_DEVICE,
                     .x = (uint16_t)x, .y = (uint16_t)y, .rgb = rgb};
    cpc_zone_set(e.zone, V_ZONE);
    return e;
}

static void test_bluetooth(void) {
    uint8_t        secret[32], dk[32], key[32];
    cpc_auth_ctx_t ctx = {.beacon_id = V_BEACON, .device_id = V_DEVICE};
    cpc_zone_set(ctx.zone, V_ZONE);
    memcpy(ctx.beacon_nonce, v_beacon_nonce, CPC_NONCE_LEN);
    memcpy(ctx.painter_nonce, v_painter_nonce, CPC_NONCE_LEN);
    cpc_venue_secret(V_PASSPHRASE, secret);
    cpc_device_key(secret, V_DEVICE, dk);
    cpc_session_key(&ctx, dk, key);
    CHECK(memcmp(key, v_session_key, 32) == 0);
    for (size_t i = 0; i < N(json_bt); i++) {
        const cpc_format_t* f = cpc_format_find((uint8_t)json_bt[i].format);
        const cpc_format_t* g = cpc_format_find(f->format == CPC_FORMAT_40X36 ? CPC_FORMAT_48X48 : CPC_FORMAT_40X36);
        // advertisement
        cpc_adv_t a = {.proto_major = f->proto_major, .proto_minor = f->proto_minor,
                       .venue_token = cpc_venue_token(V_VENUE), .beacon_id = V_BEACON, .flags = CPC_ADV_FLAG_OPEN}, b;
        uint8_t   adv[CPC_ADV_MFG_LEN];
        cpc_zone_set(a.zone, V_ZONE);
        cpc_adv_encode(&a, adv);
        CHECK(memcmp(adv, json_bt[i].adv, sizeof(adv)) == 0);
        CHECK(cpc_adv_decode(json_bt[i].adv, sizeof(adv), &b) && cpc_format_by_major(b.proto_major) == f);
        adv[4] = 3;
        CHECK(!cpc_adv_decode(adv, sizeof(adv), &b));  // unknown protocol: not a beacon for us
        // INFO names one format, everywhere the same
        const uint8_t* n = json_bt[i].info;
        CHECK(n[0] == f->proto_major && n[1] == f->proto_minor && cpc_get16(n + 6) == f->config_version);
        CHECK(cpc_get16(n + 12) == f->w && cpc_get16(n + 14) == f->h);
        // a signed event
        cpc_event_t e = event(f, 0x0102030400000001ull, f->w - 1, f->h - 1, 0xFFCC99), d;
        uint8_t     w[CPC_EVENT_WIRE_SIZE];
        cpc_event_sign(&e, key);
        cpc_event_encode(&e, w);
        CHECK(memcmp(w, json_bt[i].event, sizeof(w)) == 0);
        CHECK(cpc_event_decode(json_bt[i].event, sizeof(w), &d) && cpc_event_verify(&d, key));

        static cpc_authority_t own, other;
        uint32_t               seq = 0;
        cpc_authority_init(&own, V_ZONE, cpc_venue_token(V_VENUE), f->config_version, f->w, f->h);
        cpc_authority_init(&other, V_ZONE, cpc_venue_token(V_VENUE), g->config_version, g->w, g->h);
        CHECK(cpc_authority_apply(&own, &d, &seq) == CPC_ACCEPTED && seq == 1);
        CHECK(cpc_canvas_get(&own.canvas, f->w - 1, f->h - 1) == 0xFFCC99);
        // the beacon of the other format refuses it, also when the pixel exists there, and stores nothing
        CHECK(cpc_authority_apply(&other, &d, &seq) == CPC_REJ_ZONE && other.head_seq == 0);
        cpc_event_t in = event(f, 77, 3, 4, 0x123456);
        CHECK(cpc_authority_apply(&other, &in, &seq) == CPC_REJ_ZONE);
        in.seq = 1;
        CHECK(!cpc_authority_replay(&other, &in));  // nor from a log
        CHECK(other.head_seq == 0 && other.recent_count == 0 && cpc_canvas_get(&other.canvas, 3, 4) == CPC_BACKGROUND);
        // major and config version that do not belong together: never accepted
        in                = event(f, 78, 3, 4, 0x123456);
        in.config_version = g->config_version;
        CHECK(cpc_authority_apply(&own, &in, &seq) == CPC_REJ_ZONE && cpc_authority_apply(&other, &in, &seq) == CPC_REJ_ZONE);
        // unknown major: malformed
        in             = event(f, 79, 3, 4, 0x123456);
        in.proto_major = 3;
        CHECK(cpc_authority_apply(&own, &in, &seq) == CPC_REJ_MALFORMED);
        cpc_event_encode(&in, w);
        CHECK(!cpc_event_decode(w, sizeof(w), &d));
        CHECK(own.head_seq == 1);
        // just outside
        in = event(f, 80, f->w, 0, 1);
        CHECK(cpc_authority_apply(&own, &in, &seq) == CPC_REJ_BOUNDS);
        in = event(f, 81, 0, f->h, 1);
        CHECK(cpc_authority_apply(&own, &in, &seq) == CPC_REJ_BOUNDS);
    }
}

static void sha_text(const uint8_t* d, size_t n, char out[65]) {
    uint8_t h[32];
    cpc_sha256(d, n, h);
    for (int i = 0; i < 32; i++) sprintf(out + 2 * i, "%02x", h[i]);
}

// Every drawing: painted pixel by pixel on a beacon, saved, loaded, and still the same bytes.
static void test_drawings(const char* dir) {
    static uint8_t raw[CPC_MAX_W * CPC_MAX_H * 3 + 1], blob[16 * 1024];
    for (size_t i = 0; i < N(json_drawings); i++) {
        const cpc_format_t* f = cpc_format_find((uint8_t)json_drawings[i].format);
        char                p[512], s[65];
        snprintf(p, sizeof(p), "%s/%s", dir, json_drawings[i].file);
        FILE* in = fopen(p, "rb");
        CHECK(in != NULL);
        if (!in) continue;
        size_t n = fread(raw, 1, sizeof(raw), in), want = (size_t)f->w * f->h * 3;
        fclose(in);
        CHECK(n == want && json_drawings[i].w == f->w && json_drawings[i].h == f->h);
        static cpc_authority_t a, b;
        cpc_authority_init(&a, V_ZONE, cpc_venue_token(V_VENUE), f->config_version, f->w, f->h);
        for (int k = 0; k < f->w * f->h; k++) {
            cpc_event_t e = event(f, 1000 + (uint64_t)k, k % f->w, k / f->w,
                                  CPC_RGB(raw[3 * k], raw[3 * k + 1], raw[3 * k + 2]));
            uint32_t    seq;
            if (cpc_authority_apply(&a, &e, &seq) != CPC_ACCEPTED) CHECK(!"every pixel is accepted");
        }
        size_t len = cpc_authority_save(&a, blob, sizeof(blob));
        CHECK(len > 0 && cpc_authority_load(&b, blob, len));
        CHECK(b.canvas.w == f->w && b.canvas.h == f->h && b.config_version == f->config_version);
        CHECK(b.head_seq == (uint32_t)f->w * f->h);
        sha_text(b.canvas.px, cpc_canvas_bytes(&b.canvas), s);
        CHECK(strcmp(s, json_drawings[i].sha256) == 0);
        for (int k = 0; k < 5; k++)
            CHECK(cpc_canvas_get(&b.canvas, json_drawings[i].px[k].x, json_drawings[i].px[k].y) == json_drawings[i].px[k].rgb);
    }
}

int main(int argc, char** argv) {
    if (argc != 2) return 2;
    test_table();
    test_bluetooth();
    test_drawings(argv[1]);
    printf("%d canvas format checks, %d failed\n", checks, fails);
    return fails != 0;
}
