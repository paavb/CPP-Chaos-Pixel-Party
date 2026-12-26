// Shared application state. One instance, protected by app_lock()/app_unlock() because the BLE host task
// and the UI task both touch it. Portable: the desktop preview fills one in and renders it.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "cpc/cpc.h"
#include "btstate.h"
#include "menu.h"

// On-screen layout (720x720 panel). The canvas gets the area between header and palette, 720 x 648, with square
// cells as large as fit (view.c view_layout): 18 px for 40 x 36 (all of it), 13 px for 48 x 48 (624 x 624, centred).
#define HEADER_H   28
#define CANVAS_Y   30
#define CANVAS_H   648
#define SWATCH     24                     // 30 equal square slots x 24 px = 720 px, full width
#define PALETTE_Y  (CANVAS_Y + CANVAS_H + 10)
#define SLOTS      (CPC_PALETTE_SIZE + 1) // 29 rainbow + 1 custom

#define PENDING_MAX          64
#define RECENT_CUSTOM        6

typedef enum { ROLE_NONE = 0, ROLE_PAINTER = 1, ROLE_BEACON = 2 } role_t;

typedef enum {
    LINK_STARTING = 0,  // radio coming up
    LINK_SCANNING,      // looking for beacons
    LINK_CONNECTING,
    LINK_CONNECTED,     // GATT link up (authorization separate)
    LINK_ADVERTISING,   // beacon role
    LINK_NO_RADIO,      // BLE could not be started: see message
} link_t;

typedef struct {
    char      venue_id[24];
    char      passphrase[48];
    char      zone[CPC_ZONE_LEN + 1];  // beacon role: its grid position ("D3"); "" = not placed (CPP 0.3.0)
    char      nickname[16];            // optional, empty = anonymous (stored only for now)
    uint8_t   select_mode;             // cpc_select_mode_t
    uint32_t  preferred_beacon;
    cpc_rgb_t recent_custom[RECENT_CUSTOM];
    uint8_t   recent_count;
    uint8_t   last_role;
    uint32_t  pos_version;             // beacon role: version of its position (cpc_position_t), 0.3.0 (settings v2)
} settings_t;

typedef struct {
    bool      used;
    uint64_t  event_id;
    char      zone[CPC_ZONE_LEN];  // the zone it was drawn in: never sent to another zone's beacon
    uint8_t   format;              // and the canvas format: never sent as a pixel of the other format (0.4.0)
    uint16_t  x, y;
    uint8_t   op;
    cpc_rgb_t rgb;
    uint8_t   tries;
    uint32_t  sent_ms;  // 0 = not sent on the current link yet
} pending_t;

// EDIT_ZONE: the beacon's own position in Setup. EDIT_PLACE: placing a beacon from the menu (the connected beacon
// for a painter, itself for a beacon); it is not a setting, the role code sends or applies it (0.3.0).
typedef enum { EDIT_NONE = 0, EDIT_VENUE, EDIT_PASS, EDIT_ZONE, EDIT_NICK, EDIT_HEX, EDIT_PLACE } edit_field_t;

typedef enum { SCREEN_ROLE = 0, SCREEN_SETUP, SCREEN_CANVAS, SCREEN_BLUETOOTH, SCREEN_BEACON } screen_t;

// Beacon role: a connected painter as the status screen lists it
#define PEERS_MAX 4
typedef struct {
    uint32_t device_id;  // 0 until it authenticated
    bool     authorized;
    int      rssi;       // dBm, measured on the link; 0 = not measured yet
} peer_t;

typedef struct {
    // identity and configuration
    role_t     role;
    settings_t set;
    uint32_t   device_id;
    uint32_t   venue_token;
    char       version[48];  // "0.1.0 (revision 1)": from the image's esp_app_desc_t and CPC_REVISION

    // Canvas format in use (0.4.0), never NULL once the app runs. Beacon: chosen in Setup (settings_canvas).
    // Painter: whatever the beacon has; the Setup choice until one is found.
    const cpc_format_t* fmt;

    // canvas shown on screen: painter = beacon truth, beacon = its authority's canvas
    cpc_canvas_t     view;
    cpc_authority_t* authority;  // beacon role only
    pending_t        pending[PENDING_MAX];
    uint32_t         last_seq;    // painter: last sequence number applied from the beacon

    // status line
    link_t   link;
    bool     authorized;
    bool     beacon_trusted;     // painter: beacon proved it knows the venue secret
    char     zone[CPC_ZONE_LEN + 1];  // the zone on screen; "" while the beacon is not placed
    uint32_t beacon_id;          // painter: connected beacon; beacon: own id
    cpc_position_t place;        // position of that beacon as last known (painter: read from it; beacon: its own)
    bool     place_supported;    // painter: the connected beacon can be placed from here (protocol 1.1)
    int      rssi;
    int      painters;           // beacon: authorized connections
    uint32_t accepted, rejected; // counters for the status line
    char     message[96];
    uint32_t message_until_ms;

    // Bluetooth (0.1.1): written by the BLE task and the role code, read by the screens (all under the lock)
    bt_info_t     bt;
    beacon_obs_t  bobs;              // beacon: service registered, advertising confirmed, connections
    peer_t        peers[PEERS_MAX];  // beacon: connected painters
    int           peers_n;
    painter_obs_t pobs;              // painter: scanner, beacons heard, refusals
    char          detect_hint[72];   // painter: why a heard beacon is not connected (yet)
    char          reject_reason[72]; // painter: what the beacon said when it refused us

    // UI
    screen_t     screen;
    screen_t     back_screen;   // where Esc returns from the Bluetooth / beacon status screens
    int          role_sel;      // 0 painter, 1 beacon
    int          setup_sel;
    int          cx, cy;        // cursor cell
    int          sel;           // selected slot 0..SLOTS-1 (last = custom)
    cpc_rgb_t    palette[CPC_PALETTE_SIZE];
    cpc_rgb_t    custom;
    bool         erase_mode;
    menu_state_t menu;          // the Esc menu (menu.h, CPP 0.3.0)
    bool         list_open;     // manual beacon list
    int          list_sel;
    edit_field_t edit;          // text editor overlay
    char         edit_buf[64];
    uint32_t     now_ms;
} app_t;

extern app_t app;

void app_lock(void);
void app_unlock(void);

// Shown in the status line for a few seconds.
void app_message(const char* fmt, ...);

// Selected colour (palette slot or custom).
cpc_rgb_t app_selected_colour(const app_t* a);

// Uses another canvas format from now on: empty view, cursor inside it. Under the lock (view.c, 0.4.0).
void app_set_format(app_t* a, const cpc_format_t* f);

// Rendering (view.c, portable)
void view_draw(const app_t* a);

// The Esc menu (menu.h): what the app state means for the menu, and the text of an entry. Its right-hand
// status (e.g. "D2  connected" next to Beacon) is written to status, or "" when there is none.
menu_ctx_t  app_menu_ctx(const app_t* a);
const char* view_menu_label(const app_t* a, menu_item_t item, char* buf, int len, char* status, int slen);

// Setup entries
typedef enum { SETUP_VENUE = 0, SETUP_PASS, SETUP_ZONE, SETUP_CANVAS, SETUP_NICK, SETUP_MODE, SETUP_BACK, SETUP_COUNT } setup_item_t;

// Beacon list for the manual-selection overlay, filled by the painter BLE code (under the lock)
#define LIST_MAX 8
typedef struct {
    uint32_t beacon_id;
    char     zone[CPC_ZONE_LEN + 1];
    int      rssi;
    uint8_t  format;  // canvas format (0.4.0)
} list_entry_t;
extern list_entry_t app_list[LIST_MAX];
extern int          app_list_n;
