// The Esc menu: pages, entries and key handling (see menu.h). Portable: tested on a PC (test/test_menu.c).
#include "menu.h"

int menu_items(menu_page_t page, const menu_ctx_t* c, menu_item_t out[MENU_ITEMS_MAX]) {
    int n = 0;
    switch (page) {
        case MENU_PAGE_MAIN:
            out[n++] = MI_RESUME;
            out[n++] = MI_BEACON;
            out[n++] = MI_SETTINGS;
            out[n++] = MI_HELP;
            break;
        case MENU_PAGE_BEACON:
            if (c->beacon_role) {
                out[n++] = MI_POSITION;
                out[n++] = MI_BEACON_STATUS;
                if (c->placed) out[n++] = MI_EXPORT;  // no drawing is kept while not placed
            } else {
                out[n++] = MI_CHOOSE_BEACON;
                if (c->connected && c->can_place) out[n++] = MI_POSITION;
                if (c->connected && c->placed) out[n++] = MI_RESYNC;
                out[n++] = MI_MODE;
                if (c->connected && c->placed && !c->is_preferred) out[n++] = MI_PREFER_THIS;
            }
            break;
        case MENU_PAGE_SETTINGS:
            out[n++] = MI_BLUETOOTH;
            if (c->have_recent) out[n++] = MI_CLEAR_CUSTOM;
            out[n++] = MI_EXIT;
            break;
        case MENU_PAGE_HELP: break;
    }
    return n;
}

void menu_open(menu_state_t* m) { *m = (menu_state_t){.open = true, .page = MENU_PAGE_MAIN, .sel = 0}; }

void menu_open_help(menu_state_t* m) {
    *m = (menu_state_t){.open = true, .page = MENU_PAGE_HELP, .sel = 0, .help_direct = true};
}

static int index_of(menu_item_t i) { return i == MI_BEACON ? 1 : i == MI_SETTINGS ? 2 : i == MI_HELP ? 3 : 0; }

static void go_main(menu_state_t* m, menu_item_t from) {
    m->page        = MENU_PAGE_MAIN;
    m->sel         = index_of(from);
    m->help_direct = false;
}

menu_item_t menu_key(menu_state_t* m, const menu_ctx_t* c, menu_key_t k) {
    if (!m->open) return MI_NONE;
    menu_item_t items[MENU_ITEMS_MAX];
    int         n = menu_items(m->page, c, items);
    if (n > 0 && m->sel >= n) m->sel = n - 1;
    if (m->sel < 0) m->sel = 0;

    switch (k) {
        case MK_CLOSE: m->open = false; return MI_NONE;
        case MK_BACK:
            if (m->page == MENU_PAGE_MAIN || (m->page == MENU_PAGE_HELP && m->help_direct)) m->open = false;
            else go_main(m, m->page == MENU_PAGE_BEACON ? MI_BEACON : m->page == MENU_PAGE_SETTINGS ? MI_SETTINGS : MI_HELP);
            return MI_NONE;
        case MK_UP:
            if (n > 0) m->sel = (m->sel + n - 1) % n;
            return MI_NONE;
        case MK_DOWN:
            if (n > 0) m->sel = (m->sel + 1) % n;
            return MI_NONE;
        case MK_ENTER:
            if (m->page == MENU_PAGE_HELP) return MI_DIAGNOSTICS;
            if (n == 0) return MI_NONE;
            switch (items[m->sel]) {
                case MI_RESUME: m->open = false; return MI_NONE;
                case MI_BEACON: m->page = MENU_PAGE_BEACON; m->sel = 0; return MI_NONE;
                case MI_SETTINGS: m->page = MENU_PAGE_SETTINGS; m->sel = 0; return MI_NONE;
                case MI_HELP: m->page = MENU_PAGE_HELP; m->sel = 0; m->help_direct = false; return MI_NONE;
                default: return items[m->sel];
            }
    }
    return MI_NONE;
}

bool menu_item_stays_open(menu_item_t i) { return i == MI_MODE || i == MI_BLUETOOTH; }
