// See catchup.h.
#include "catchup.h"
#include <string.h>

void catchup_begin(catchup_t* c) {
    c->n        = 0;
    c->overflow = false;
    c->active   = true;
}

void catchup_end(catchup_t* c) { c->active = false; }

void catchup_add(catchup_t* c, uint32_t seq, uint16_t x, uint16_t y, cpc_rgb_t rgb) {
    if (!c->active || c->overflow) return;
    int i = c->n;  // nearly always the newest: look from the end
    while (i > 0 && c->px[i - 1].seq > seq) i--;
    if (i > 0 && c->px[i - 1].seq == seq) return;  // twice
    if (c->n >= CATCHUP_MAX) {
        c->overflow = true;
        return;
    }
    memmove(&c->px[i + 1], &c->px[i], sizeof(c->px[0]) * (size_t)(c->n - i));
    c->px[i] = (catchup_px_t){.seq = seq, .x = x, .y = y, .rgb = rgb};
    c->n++;
}

catchup_status_t catchup_check(const catchup_t* c, uint32_t head0, uint32_t head1) {
    if (c->overflow) return CATCHUP_FULL;
    if (head1 < head0) return CATCHUP_FULL;  // the beacon started again with another canvas: nothing fits
    uint32_t next = head0 + 1;
    for (int i = 0; i < c->n && next <= head1; i++) {
        if (c->px[i].seq < next) continue;
        if (c->px[i].seq != next) return CATCHUP_MISSING;
        next++;
    }
    return next > head1 ? CATCHUP_OK : CATCHUP_MISSING;
}

uint32_t catchup_apply(const catchup_t* c, cpc_canvas_t* canvas, uint32_t head0, bool* gap) {
    uint32_t seq = head0;
    *gap         = false;
    for (int i = 0; i < c->n; i++) {
        const catchup_px_t* p = &c->px[i];
        if (p->seq <= seq) continue;
        if (p->seq != seq + 1) {
            *gap = true;
            break;
        }
        cpc_canvas_set(canvas, p->x, p->y, p->rgb);
        seq = p->seq;
    }
    return seq;
}
