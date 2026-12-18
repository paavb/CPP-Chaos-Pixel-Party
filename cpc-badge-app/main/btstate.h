// Bluetooth state for CPC: what the radio really does, step by step, and what the screens may claim.
// Portable (no ESP-IDF): the sequence runs against a table of platform calls, so the desktop tests can make any
// step fail or hang and check what the user is told. ble_common.c supplies the real calls.
//
// Rules this module enforces:
//  - ON / ACTIVE is only shown after the underlying step confirmed it (controller enabled, host synced,
//    advertising reported active by NimBLE), never because a key was pressed;
//  - every failure names the step and the error code;
//  - switching off tears down exactly what was brought up, in reverse order, and only then reports OFF;
//  - "not authorized" (the beacon refused our credentials) is a different state from "no beacon heard".
#pragma once
#include <stdbool.h>
#include <stdint.h>

typedef enum {
    BT_OFF = 0,     // not started, or switched off and confirmed
    BT_STARTING,    // bring-up running (see step)
    BT_ON,          // controller enabled and NimBLE host synced
    BT_STOPPING,    // teardown running
    BT_FAILED,      // a step failed: see step / err / error; retry possible
} bt_power_t;

typedef enum {
    BTS_NONE = 0,
    BTS_RADIO,        // ESP32-C6 power to application mode (BSP)
    BTS_HOSTED,       // ESP-Hosted on the P4 (wifi_remote_initialize)
    BTS_LINK,         // SDIO link to the C6 up (esp_hosted_connect_to_slave)
    BTS_CTRL_INIT,    // BLE controller on the C6: init (RPC)
    BTS_CTRL_ENABLE,  // BLE controller on the C6: enable (RPC)
    BTS_HOST_INIT,    // NimBLE host on the P4 (nimble_port_init)
    BTS_SERVICES,     // role's GATT services registered (beacon)
    BTS_HOST_START,   // NimBLE host task started
    BTS_HOST_SYNC,    // host and controller in sync over HCI (VHCI), own address known
    BTS_READY,
    BTS_STOP_HOST,    // nimble_port_stop: connections, advertising, scanning end
    BTS_STOP_DEINIT,  // nimble_port_deinit
    BTS_CTRL_DISABLE, // controller disable (RPC)
    BTS_CTRL_DEINIT,  // controller deinit (RPC)
    BTS_COUNT
} bt_step_t;

// What has been brought up (and therefore must be taken down).
enum {
    BT_UP_CTRL_INIT   = 1 << 0,
    BT_UP_CTRL_ENABLE = 1 << 1,
    BT_UP_HOST_INIT   = 1 << 2,
    BT_UP_HOST_TASK   = 1 << 3,
};

typedef struct {
    bt_power_t power;
    bt_step_t  step;           // current step (STARTING/STOPPING) or the failed one (FAILED)
    uint32_t   step_since_ms;  // when the current step started
    uint32_t   changed_ms;     // when power last changed
    int        err;            // error code of the failed step (esp_err_t / NimBLE rc)
    char       error[96];      // what failed, for the screen
    uint32_t   up;             // BT_UP_* flags
    bool       synced;
    uint8_t    addr[6];        // own BLE address (valid when have_addr), little-endian as NimBLE gives it
    bool       have_addr;
    char       c6_fw[24];      // ESP-Hosted firmware version on the C6, "" if unknown
    char       previous[80];   // last run's start trace if it did not end cleanly ("" if it did)
    uint32_t   starts, stops;  // counters (status screen)
} bt_info_t;

// Platform calls. Each returns 0 on success, else an error code. All are called from one task.
typedef struct {
    int (*radio_on)(void);
    int (*hosted_init)(void);
    int (*hosted_link)(void);
    int (*ctrl_init)(void);
    int (*ctrl_enable)(void);
    int (*host_init)(void);
    int (*services)(void);     // may be NULL (painter)
    int (*host_start)(void);
    int (*host_stop)(void);
    int (*host_deinit)(void);
    int (*ctrl_disable)(void);
    int (*ctrl_deinit)(void);
    void (*fw_version)(char* out, int len);  // may be NULL
    bool (*synced)(void);                    // true once the host's sync callback ran
    uint32_t (*now_ms)(void);
    void (*sleep_ms)(uint32_t ms);
    void (*lock)(void);
    void (*unlock)(void);
    void (*trace)(const char* line);         // persistent breadcrumb (may be NULL)
} bt_ops_t;

#define BT_CTRL_INIT_TRIES 10    // the controller RPC fails until ESP-Hosted reports the link up: retry, 300 ms apart
#define BT_CTRL_RETRY_MS   300
#define BT_SYNC_TIMEOUT_MS 10000 // host <-> controller sync over VHCI

const char* bt_step_name(bt_step_t s);
const char* bt_power_name(bt_power_t p);

// Brings Bluetooth up. Tears down whatever an earlier failed or partial start left first. Returns true when ON.
bool bt_bringup(bt_info_t* bt, const bt_ops_t* ops);
// Takes down what is up, in reverse order. Returns true when OFF; false (FAILED, with the step) otherwise.
bool bt_teardown(bt_info_t* bt, const bt_ops_t* ops);

// ---------------------------------------------------------------- what the screens show
typedef enum { BT_UI_OK = 0, BT_UI_BUSY, BT_UI_BAD, BT_UI_OFF } bt_ui_t;

// Subsystem line for the Bluetooth screen: "Enabled", "Disabled", "Unavailable", "Starting", "Stopping".
const char* bt_subsystem_text(const bt_info_t* bt, bt_ui_t* tone);

// Beacon service (beacon role).
typedef enum { BEACON_SVC_OFF = 0, BEACON_SVC_STARTING, BEACON_SVC_ACTIVE, BEACON_SVC_FAILED } beacon_svc_t;
typedef struct {
    bool     services_ok;    // GATT service registered
    bool     adv_active;     // last check: NimBLE reports advertising
    int      adv_rc;         // last ble_gap_adv_start result (0 ok)
    uint32_t adv_checked_ms; // when adv_active was last read (0 = never)
    int      open_conns;     // connected painters (any state)
    int      max_conns;      // advertising stops while full (by design)
} beacon_obs_t;
#define BEACON_CHECK_STALE_MS 3000  // a check older than this proves nothing

beacon_svc_t beacon_service(const bt_info_t* bt, const beacon_obs_t* o, uint32_t now_ms);
const char*  beacon_service_name(beacon_svc_t s);
// "ACTIVE", "NOT ADVERTISING (full: 4 painters)", "NOT ADVERTISING", "NOT CHECKED"
const char*  beacon_adv_text(const bt_info_t* bt, const beacon_obs_t* o, uint32_t now_ms, char* buf, int len);

// Painter: one diagnosis from everything known, most fundamental first.
typedef enum {
    PD_BT_UNAVAILABLE = 0,  // bring-up failed (see error)
    PD_BT_DISABLED,         // switched off by the user
    PD_BT_INITIALIZING,     // bring-up running
    PD_SCANNER_UNAVAILABLE, // scanning could not be started (rc)
    PD_NOT_AUTHORIZED,      // a beacon refused our credentials (venue passphrase / ID)
    PD_NO_BEACON,           // scanning, no CPC beacon of this venue heard
    PD_OTHER_VENUE,         // only CPC beacons of another venue heard
    PD_BEACON_DETECTED,     // heard, not (yet) chosen: see hint (weak, dwell, manual mode)
    PD_CONNECTING,
    PD_AUTHORIZING,
    PD_READY,               // connected and authorized: drawing works
} painter_diag_t;

typedef struct {
    bool     scan_active;
    int      scan_rc;            // last ble_gap_disc result
    uint32_t scan_fail_ms;       // when scanning last failed (0 = never)
    int      heard;              // beacons of this venue currently known
    int      best_rssi;          // of those (dBm)
    uint32_t other_venue_ms;     // last time a CPC beacon of another venue was heard (0 = never)
    uint32_t reject_ms;          // last time a beacon refused our authentication (0 = never)
    bool     connecting, connected, authorized;
} painter_obs_t;
#define PAINTER_REJECT_SHOW_MS 20000  // a refusal stays the diagnosis this long (unless authorized meanwhile)
#define PAINTER_OTHER_VENUE_MS 6000

painter_diag_t painter_diagnose(const bt_info_t* bt, const painter_obs_t* o, uint32_t now_ms);
const char*    painter_diag_label(painter_diag_t d, bt_ui_t* tone);  // short, for the header
const char*    painter_diag_hint(painter_diag_t d);                   // one line: what to do

// "uptime 12:34" style time for "last status check" (the badge has no real-time clock in CPC)
void bt_format_uptime(uint32_t ms, char* buf, int len);
