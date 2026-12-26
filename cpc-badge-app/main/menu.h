// The Esc menu (CPP 0.3.0): which entries exist on which page, and how the keys move through them.
// Portable and free of app state, so the desktop tests check every page and every key (test/test_menu.c).
//
//   Main      Resume | Beacon | Settings | Help & About          (always four, Resume first)
//   Beacon    painter: Choose beacon, [Position], [Resync canvas], Selection mode, [Make <zone> preferred]
//             beacon:  Position, Beacon status, [Export saved drawing to SD card]
//             Position (0.3.0): place the beacon on the grid, move it or remove it
//   Settings  Bluetooth on/off, [Forget recent custom colours], Exit to launcher
//   Help      the key legend and the version; Enter opens the Bluetooth/connection details
//
// [..] only when it can do something. Esc goes one step back (a page to Main, Main to the canvas); F1 closes the
// menu from anywhere. Help opened with H or ? on the canvas goes straight back to the canvas.
#pragma once
#include <stdbool.h>

typedef enum { MENU_PAGE_MAIN = 0, MENU_PAGE_BEACON, MENU_PAGE_SETTINGS, MENU_PAGE_HELP } menu_page_t;

typedef enum {
    MI_NONE = 0,
    // main
    MI_RESUME,
    MI_BEACON,
    MI_SETTINGS,
    MI_HELP,
    // beacon page
    MI_CHOOSE_BEACON,
    MI_MODE,
    MI_PREFER_THIS,
    MI_RESYNC,
    MI_BEACON_STATUS,
    MI_EXPORT,
    MI_POSITION,  // 0.3.0
    // settings page
    MI_BLUETOOTH,
    MI_CLEAR_CUSTOM,
    MI_EXIT,
    // help page (Enter)
    MI_DIAGNOSTICS,
} menu_item_t;

#define MENU_ITEMS_MAX 5  // the main page always has four

// What the menu needs to know about the app to decide which entries make sense right now.
typedef struct {
    bool beacon_role;     // false: painter
    bool connected;       // painter: linked to a beacon
    bool placed;          // beacon: itself on the grid; painter: the connected beacon on the grid (0.3.0)
    bool can_place;       // beacon: always; painter: connected, authorized and the beacon supports it (0.3.0)
    bool is_preferred;    // painter: that beacon is already the preferred one
    bool have_recent;     // recent custom colours exist
} menu_ctx_t;

typedef struct {
    bool        open;
    menu_page_t page;
    int         sel;
    bool        help_direct;  // help opened from the canvas (H / ?): Esc goes back to the canvas
} menu_state_t;

typedef enum { MK_UP, MK_DOWN, MK_ENTER, MK_BACK, MK_CLOSE } menu_key_t;

// Entries of a page for this context, in display order; returns how many (0 for the help page).
int menu_items(menu_page_t page, const menu_ctx_t* c, menu_item_t out[MENU_ITEMS_MAX]);

// Opens the menu on the main page with Resume selected, or directly on the help page.
void menu_open(menu_state_t* m);
void menu_open_help(menu_state_t* m);

// One key. Moves between entries and pages itself; returns the entry the app must carry out, or MI_NONE.
// Keeps the selection inside the page when entries come and go (e.g. Resync disappears on a disconnect).
menu_item_t menu_key(menu_state_t* m, const menu_ctx_t* c, menu_key_t k);

// Entries that switch something and keep the menu open, so the new state is visible.
bool menu_item_stays_open(menu_item_t i);
