// Desktop tests of the Esc menu (CPP 0.3.0, menu.c): which entries each page shows for each role and situation,
// and how the keys move through the pages. The rules: at most four entries per page; Resume first on the main
// page and selected on opening; entries only when they can do something; Esc one step back; F1 closes.
#include <stdio.h>
#include <string.h>
#include "menu.h"

static int checks, failed;
#define CHECK(c)                                                                  \
    do {                                                                          \
        checks++;                                                                 \
        if (!(c)) {                                                               \
            failed++;                                                             \
            printf("FAIL %s:%d: %s\n", __FILE__, __LINE__, #c);                   \
        }                                                                         \
    } while (0)

static int has(const menu_item_t* it, int n, menu_item_t x) {
    for (int i = 0; i < n; i++)
        if (it[i] == x) return 1;
    return 0;
}

static void test_pages(void) {
    menu_item_t it[MENU_ITEMS_MAX];
    // every combination of the context: page sizes, order, no entry of the other role
    for (int bits = 0; bits < 64; bits++) {
        menu_ctx_t c = {.beacon_role = bits & 1, .connected = (bits >> 1) & 1, .is_preferred = (bits >> 2) & 1,
                        .have_recent = (bits >> 3) & 1, .placed = (bits >> 4) & 1, .can_place = (bits >> 5) & 1};
        int n = menu_items(MENU_PAGE_MAIN, &c, it);
        CHECK(n == 4);
        CHECK(it[0] == MI_RESUME && it[1] == MI_BEACON && it[2] == MI_SETTINGS && it[3] == MI_HELP);

        n = menu_items(MENU_PAGE_BEACON, &c, it);
        CHECK(n >= 2 && n <= MENU_ITEMS_MAX);
        if (c.beacon_role) {
            // the beacon can always place itself; export only while it keeps a drawing
            CHECK(it[0] == MI_POSITION && it[1] == MI_BEACON_STATUS);
            CHECK(n == (c.placed ? 3 : 2) && has(it, n, MI_EXPORT) == c.placed);
            CHECK(!has(it, n, MI_CHOOSE_BEACON) && !has(it, n, MI_RESYNC));
        } else {
            CHECK(it[0] == MI_CHOOSE_BEACON && has(it, n, MI_MODE));
            CHECK(!has(it, n, MI_EXPORT) && !has(it, n, MI_BEACON_STATUS));
            CHECK(has(it, n, MI_POSITION) == (c.connected && c.can_place));
            CHECK(has(it, n, MI_RESYNC) == (c.connected && c.placed));
            CHECK(has(it, n, MI_PREFER_THIS) == (c.connected && c.placed && !c.is_preferred));
            if (has(it, n, MI_POSITION)) CHECK(it[1] == MI_POSITION);  // right under Choose beacon
        }

        n = menu_items(MENU_PAGE_SETTINGS, &c, it);
        CHECK(it[0] == MI_BLUETOOTH && it[n - 1] == MI_EXIT);
        CHECK(n == (c.have_recent ? 3 : 2));
        CHECK(has(it, n, MI_CLEAR_CUSTOM) == c.have_recent);

        CHECK(menu_items(MENU_PAGE_HELP, &c, it) == 0);
    }
}

static void test_keys(void) {
    menu_ctx_t   painter = {.connected = true, .placed = true, .can_place = true};
    menu_ctx_t   beacon  = {.beacon_role = true, .placed = true, .can_place = true};
    menu_state_t m;

    // opening: main page, Resume selected; Enter on Resume closes; so does Esc
    menu_open(&m);
    CHECK(m.open && m.page == MENU_PAGE_MAIN && m.sel == 0);
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_NONE && !m.open);
    menu_open(&m);
    CHECK(menu_key(&m, &painter, MK_BACK) == MI_NONE && !m.open);

    // a closed menu ignores keys
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_NONE && !m.open);

    // wrap around on the main page
    menu_open(&m);
    menu_key(&m, &painter, MK_UP);
    CHECK(m.sel == 3);
    menu_key(&m, &painter, MK_DOWN);
    CHECK(m.sel == 0);

    // Beacon page (painter, connected): Choose, Position, Resync, Selection, Make preferred
    menu_key(&m, &painter, MK_DOWN);
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_NONE && m.page == MENU_PAGE_BEACON && m.sel == 0);
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_CHOOSE_BEACON);
    menu_key(&m, &painter, MK_DOWN);
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_POSITION);
    menu_key(&m, &painter, MK_DOWN);
    menu_key(&m, &painter, MK_DOWN);
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_MODE);
    menu_key(&m, &painter, MK_DOWN);
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_PREFER_THIS);
    // Esc returns to Main with Beacon selected, a second Esc closes
    menu_key(&m, &painter, MK_BACK);
    CHECK(m.open && m.page == MENU_PAGE_MAIN && m.sel == 1);
    menu_key(&m, &painter, MK_BACK);
    CHECK(!m.open);

    // F1 closes from any page
    menu_open(&m);
    menu_key(&m, &painter, MK_DOWN);
    menu_key(&m, &painter, MK_DOWN);
    menu_key(&m, &painter, MK_ENTER);
    CHECK(m.page == MENU_PAGE_SETTINGS);
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_BLUETOOTH);
    menu_key(&m, &painter, MK_UP);  // wraps to the last entry: Exit
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_EXIT);
    menu_key(&m, &painter, MK_CLOSE);
    CHECK(!m.open);

    // the selection stays inside the page when entries disappear (disconnect while the last entry is selected)
    menu_open(&m);
    menu_key(&m, &painter, MK_DOWN);
    menu_key(&m, &painter, MK_ENTER);
    menu_key(&m, &painter, MK_UP);  // last entry: Make preferred
    menu_ctx_t gone = {.connected = false};
    CHECK(menu_key(&m, &gone, MK_ENTER) == MI_MODE);  // clamped to the last remaining entry
    CHECK(m.sel == 1);

    // beacon role: Position first, then status and export
    menu_open(&m);
    menu_key(&m, &beacon, MK_DOWN);
    menu_key(&m, &beacon, MK_ENTER);
    CHECK(menu_key(&m, &beacon, MK_ENTER) == MI_POSITION);
    menu_key(&m, &beacon, MK_DOWN);
    CHECK(menu_key(&m, &beacon, MK_ENTER) == MI_BEACON_STATUS);
    menu_key(&m, &beacon, MK_DOWN);
    CHECK(menu_key(&m, &beacon, MK_ENTER) == MI_EXPORT);
    // a beacon that is not placed: no export (nothing kept), Position still there
    menu_ctx_t loose = {.beacon_role = true, .can_place = true};
    menu_open(&m);
    menu_key(&m, &loose, MK_DOWN);
    menu_key(&m, &loose, MK_ENTER);
    menu_key(&m, &loose, MK_DOWN);
    menu_key(&m, &loose, MK_DOWN);  // two entries: back on the first
    CHECK(m.sel == 0 && menu_key(&m, &loose, MK_ENTER) == MI_POSITION);

    // a painter connected to a beacon nobody placed: Position, no Resync / Make preferred
    menu_ctx_t unplaced = {.connected = true, .can_place = true};
    menu_item_t it[MENU_ITEMS_MAX];
    int         n = menu_items(MENU_PAGE_BEACON, &unplaced, it);
    CHECK(n == 3 && it[0] == MI_CHOOSE_BEACON && it[1] == MI_POSITION && it[2] == MI_MODE);
    // connected to a 1.0 beacon: it cannot be placed from here
    menu_ctx_t old = {.connected = true, .placed = true};
    n = menu_items(MENU_PAGE_BEACON, &old, it);
    CHECK(!has(it, n, MI_POSITION) && has(it, n, MI_RESYNC));

    // help from the menu: Esc back to Main on Help; Enter asks for the diagnostics
    menu_open(&m);
    menu_key(&m, &painter, MK_UP);
    menu_key(&m, &painter, MK_ENTER);
    CHECK(m.page == MENU_PAGE_HELP && !m.help_direct);
    CHECK(menu_key(&m, &painter, MK_UP) == MI_NONE && menu_key(&m, &painter, MK_DOWN) == MI_NONE);
    CHECK(menu_key(&m, &painter, MK_ENTER) == MI_DIAGNOSTICS);
    menu_key(&m, &painter, MK_BACK);
    CHECK(m.open && m.page == MENU_PAGE_MAIN && m.sel == 3);

    // help from the canvas (H / ?): Esc goes straight back to the canvas
    menu_open_help(&m);
    CHECK(m.open && m.page == MENU_PAGE_HELP && m.help_direct);
    menu_key(&m, &painter, MK_BACK);
    CHECK(!m.open);

    // which entries keep the menu open
    CHECK(menu_item_stays_open(MI_MODE) && menu_item_stays_open(MI_BLUETOOTH));
    CHECK(!menu_item_stays_open(MI_RESYNC) && !menu_item_stays_open(MI_EXIT) && !menu_item_stays_open(MI_EXPORT));
    CHECK(!menu_item_stays_open(MI_POSITION));  // opens the position editor
}

int main(void) {
    test_pages();
    test_keys();
    printf("%d menu checks, %d failed\n", checks, failed);
    return failed != 0;
}
