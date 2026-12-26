// Loading a canvas while others draw (catchup.c): random orders, losses and overflow against a simple model.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "catchup.h"

static int checks, failures;
#define CHECK(c)                                                                  \
    do {                                                                          \
        checks++;                                                                 \
        if (!(c)) {                                                               \
            failures++;                                                           \
            fprintf(stderr, "%s:%d: CHECK failed: %s\n", __FILE__, __LINE__, #c); \
        }                                                                         \
    } while (0)

static catchup_t    keep;
static cpc_canvas_t beacon, read_;
static catchup_px_t all[2000];

// The beacon has head0 pixels, then draws n more while the painter reads the canvas in parts of 200 bytes.
static void round_trip(int w, int h, uint32_t head0, int n, int lose, int late) {
    cpc_canvas_init(&beacon, (uint16_t)w, (uint16_t)h, CPC_BACKGROUND);
    for (int i = 0; i < 300; i++) cpc_canvas_set(&beacon, rand() % w, rand() % h, (cpc_rgb_t)rand() & 0xFFFFFF);
    cpc_canvas_init(&read_, (uint16_t)w, (uint16_t)h, 0x123456);
    catchup_begin(&keep);
    // an old one that INFO counted already
    if (head0) catchup_add(&keep, head0, 0, 0, 0x00FF00);
    size_t total = cpc_canvas_bytes(&beacon), off = 0;
    int    done  = 0;
    while (off < total || done < n - late) {
        int k = off < total ? rand() % 4 : n - late - done;
        for (; k > 0 && done < n - late; k--, done++) {
            all[done] = (catchup_px_t){.seq = head0 + 1 + (uint32_t)done, .x = (uint16_t)(rand() % w),
                                       .y = (uint16_t)(rand() % 3), .rgb = (cpc_rgb_t)rand() & 0xFFFFFF};
            cpc_canvas_set(&beacon, all[done].x, all[done].y, all[done].rgb);
            if (done != lose) catchup_add(&keep, all[done].seq, all[done].x, all[done].y, all[done].rgb);
            if (done != lose && rand() % 5 == 0) catchup_add(&keep, all[done].seq, 1, 1, 0);  // twice: the first one counts
        }
        if (off < total) {
            size_t part = total - off < 200 ? total - off : 200;
            memcpy(read_.px + off, beacon.px + off, part);
            off += part;
        }
    }
    uint32_t head1 = head0 + (uint32_t)done;
    for (; done < n; done++) {  // drawn after INFO was read
        all[done] = (catchup_px_t){.seq = head0 + 1 + (uint32_t)done, .x = (uint16_t)(rand() % w),
                                   .y = (uint16_t)(rand() % h), .rgb = (cpc_rgb_t)rand() & 0xFFFFFF};
        cpc_canvas_set(&beacon, all[done].x, all[done].y, all[done].rgb);
        if (done != lose) catchup_add(&keep, all[done].seq, all[done].x, all[done].y, all[done].rgb);
    }
    catchup_status_t st = catchup_check(&keep, head0, head1);
    if (lose >= 0 && lose < n - late) {
        CHECK(st == CATCHUP_MISSING);
        catchup_add(&keep, all[lose].seq, all[lose].x, all[lose].y, all[lose].rgb);  // it was only late
        CHECK(catchup_check(&keep, head0, head1) == CATCHUP_OK);
        lose = -1;
    } else {
        CHECK(st == CATCHUP_OK);
    }
    bool     gap;
    uint32_t seq = catchup_apply(&keep, &read_, head0, &gap);
    if (lose >= 0) {
        CHECK(seq == head0 + (uint32_t)lose);
        CHECK(gap == (lose < n - 1));
        return;
    }
    CHECK(seq == head0 + (uint32_t)n && !gap);
    CHECK(memcmp(read_.px, beacon.px, total) == 0);
}

int main(void) {
    srand(1);
    for (int i = 0; i < 400; i++) {
        int w = i & 1 ? 48 : 40, h = i & 1 ? 48 : 36, n = rand() % 200;
        uint32_t head0 = i % 7 ? (uint32_t)rand() % 5000 : 0;
        round_trip(w, h, head0, n, -1, 0);
        round_trip(w, h, head0, n + 20, -1, 10);
        round_trip(w, h, head0, n + 20, rand() % (n + 20), 10);
    }
    // nothing drawn meanwhile: as before
    catchup_begin(&keep);
    CHECK(catchup_check(&keep, 7, 7) == CATCHUP_OK && catchup_check(&keep, 7, 8) == CATCHUP_MISSING);
    CHECK(catchup_check(&keep, 7, 3) == CATCHUP_FULL);  // the beacon began a new canvas
    // out of order
    for (uint32_t s = 20; s > 10; s--) catchup_add(&keep, s, 0, 0, s);
    CHECK(catchup_check(&keep, 10, 20) == CATCHUP_OK && keep.n == 10);
    // full: CATCHUP_MAX fit, one more does not, and a new attempt starts clean
    catchup_begin(&keep);
    for (uint32_t s = 1; s <= CATCHUP_MAX; s++) catchup_add(&keep, s, 0, 0, 0);
    CHECK(catchup_check(&keep, 0, CATCHUP_MAX) == CATCHUP_OK);
    catchup_add(&keep, CATCHUP_MAX + 1, 0, 0, 0);
    CHECK(catchup_check(&keep, 0, CATCHUP_MAX) == CATCHUP_FULL);
    catchup_begin(&keep);
    CHECK(keep.n == 0 && catchup_check(&keep, 5, 5) == CATCHUP_OK);
    catchup_end(&keep);
    catchup_add(&keep, 6, 0, 0, 0);
    CHECK(keep.n == 0);
    printf("%d canvas loading checks, %d failed\n", checks, failures);
    return failures != 0;
}
