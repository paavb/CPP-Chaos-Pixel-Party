// Painter: loading a canvas while others keep drawing in the zone (CPP 0.3.1). Portable, tested on a PC by
// cpc-badge-app/test/test_catchup.c.
//
// Reading a canvas takes seconds and many separate reads. Up to 0.3.0 a painter only accepted it when nobody drew
// meanwhile, so it could not get into a busy zone. Now every pixel that arrives during loading is kept:
//
//   catchup_begin()                      notifications are already on
//   head0 = INFO, read the canvas, head1 = INFO
//   catchup_check(head0, head1)          have all pixels head0+1 .. head1 arrived?
//   catchup_apply(canvas, head0)         repeat them on the canvas, in order
//
// A canvas part that was read late may already hold some of these pixels. Repeating all of them in order gives
// the right end result anyway: the last pixel of every cell wins.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "cpc/cpc.h"

#define CATCHUP_MAX 512  // pixels kept during one attempt; more: load again

typedef struct {
    uint32_t  seq;
    uint16_t  x, y;
    cpc_rgb_t rgb;
} catchup_px_t;

typedef struct {
    bool         active;    // loading: keep what arrives
    bool         overflow;  // more than CATCHUP_MAX arrived
    int          n;
    catchup_px_t px[CATCHUP_MAX];  // ordered by seq, each seq once
} catchup_t;

typedef enum {
    CATCHUP_OK = 0,
    CATCHUP_MISSING,  // a pixel up to head1 has not arrived (yet)
    CATCHUP_FULL,     // too many: load again
} catchup_status_t;

void catchup_begin(catchup_t* c);
void catchup_end(catchup_t* c);
// Keeps one accepted pixel (rgb: the resulting colour, the background for an erased one).
void catchup_add(catchup_t* c, uint32_t seq, uint16_t x, uint16_t y, cpc_rgb_t rgb);
catchup_status_t catchup_check(const catchup_t* c, uint32_t head0, uint32_t head1);
// Repeats the kept pixels after head0 on the canvas, up to the first one that is missing. Returns the sequence
// number the canvas is at. *gap: later pixels are waiting behind a missing one, so load again soon.
uint32_t catchup_apply(const catchup_t* c, cpc_canvas_t* canvas, uint32_t head0, bool* gap);
