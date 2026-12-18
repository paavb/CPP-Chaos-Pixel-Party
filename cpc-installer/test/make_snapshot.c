// Writes a CPC drawing snapshot with cpc-core's own cpc_authority_save, for the installer's snapshot tests.
// usage: make_snapshot <out.cpcz>
#include <stdio.h>
#include <stdlib.h>
#include "cpc/cpc.h"

int main(int argc, char** argv) {
    if (argc < 2) return 2;
    static cpc_authority_t a;
    cpc_authority_init(&a, "D2", 0x1234abcd, 1, 40, 36);
    for (int x = 0; x < 40; x++) cpc_canvas_set(&a.canvas, x, 0, CPC_RGB(255, 0, 0));
    cpc_canvas_set(&a.canvas, 39, 35, CPC_RGB(0x12, 0x34, 0x56));
    cpc_canvas_set(&a.canvas, 5, 7, CPC_RGB(0, 0, 0));
    a.head_seq     = 4242;
    a.recent_count = 3;
    a.recent_next  = 3;
    for (int i = 0; i < 3; i++) { a.recent[i].event_id = 0x1122334455667700ull + i; a.recent[i].seq = 4240 + i; }
    static uint8_t buf[100000];
    size_t         n = cpc_authority_save(&a, buf, sizeof(buf));
    FILE*          f = fopen(argv[1], "wb");
    if (!n || !f || fwrite(buf, 1, n, f) != n) return 1;
    fclose(f);
    printf("%zu\n", n);
    return 0;
}
