// Desktop tests for the badge's text editor rules (main/edit.c): maximum and too-long input per field.
// Built with -O2 -Wall -Wextra -Werror -Wformat-truncation=2: no warning is suppressed.
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include "edit.h"

static int fails, checks;
#define CHECK(c)                                                    \
    do {                                                            \
        checks++;                                                   \
        if (!(c)) {                                                 \
            fails++;                                                \
            printf("FAIL %s:%d: %s\n", __FILE__, __LINE__, #c);     \
        }                                                           \
    } while (0)

static void defaults(settings_t* s) {
    memset(s, 0, sizeof(*s));
    strcpy(s->venue_id, "home");
    strcpy(s->passphrase, "cpc-home-test");
    strcpy(s->zone, "D2");
}

// Types n characters (cycling a..z) into an empty editor; returns how many were accepted.
static int type_n(edit_field_t f, char* buf, size_t cap, int n, edit_status_t* last) {
    int ok = 0;
    buf[0] = 0;
    for (int i = 0; i < n; i++) {
        *last = edit_insert(f, buf, cap, (char)('a' + i % 26));
        if (*last == EDIT_OK) ok++;
    }
    return ok;
}

static void test_limits(void) {
    settings_t s;
    CHECK(edit_max_len(EDIT_NICK) == 15 && edit_max_len(EDIT_NICK) == sizeof(s.nickname) - 1);
    CHECK(edit_max_len(EDIT_VENUE) == 23 && edit_max_len(EDIT_VENUE) == sizeof(s.venue_id) - 1);
    CHECK(edit_max_len(EDIT_PASS) == 47 && edit_max_len(EDIT_PASS) == sizeof(s.passphrase) - 1);
    CHECK(edit_max_len(EDIT_ZONE) == CPC_ZONE_LEN && edit_max_len(EDIT_ZONE) == sizeof(s.zone) - 1);
    CHECK(edit_max_len(EDIT_HEX) == 7);
    CHECK(edit_max_len(EDIT_NONE) == 0);
    app_t a;  // the editor buffer is big enough for every field
    CHECK(edit_max_len(EDIT_PLACE) == CPC_ZONE_LEN);
    for (int f = EDIT_VENUE; f <= EDIT_PLACE; f++) CHECK(edit_max_len((edit_field_t)f) < sizeof(a.edit_buf));
}

// Per field: exactly max characters are accepted, the next one is refused with EDIT_FULL (not dropped
// silently), the buffer is unchanged by the refusal, and saving keeps every character.
static void test_max_and_too_long(edit_field_t f, size_t member_off, size_t member_size) {
    char          buf[64];
    edit_status_t last = EDIT_OK;
    size_t        max  = edit_max_len(f);
    int           ok   = type_n(f, buf, sizeof(buf), (int)max + 5, &last);
    CHECK((size_t)ok == max);
    CHECK(last == EDIT_FULL);
    CHECK(strlen(buf) == max);
    char before[64];
    strcpy(before, buf);
    CHECK(edit_insert(f, buf, sizeof(buf), 'z') == EDIT_FULL && strcmp(buf, before) == 0);
    settings_t s;
    defaults(&s);
    if (f == EDIT_ZONE) strcpy(buf, "aa12");  // 0.3.0: a position must be a grid label; the longest one fits exactly
    CHECK(edit_commit(f, buf, &s, NULL) == EDIT_OK);
    const char* saved = (const char*)&s + member_off;
    // nothing cut off (the zone is stored upper case by design)
    CHECK(strlen(saved) == max && (f == EDIT_ZONE ? strncasecmp(saved, buf, max) : memcmp(saved, buf, max)) == 0);
    CHECK(saved[max] == 0 && max + 1 == member_size);              // NUL inside the field

    // a buffer longer than the field (only possible if filled elsewhere) is refused, setting unchanged
    char too_long[64];
    memset(too_long, 'x', max + 1);
    too_long[max + 1] = 0;
    settings_t t;
    defaults(&t);
    settings_t t0 = t;
    CHECK(edit_commit(f, too_long, &t, NULL) == EDIT_TOO_LONG);
    CHECK(memcmp(&t, &t0, sizeof(t)) == 0);
    // backspace makes room again
    edit_backspace(buf);
    CHECK(edit_insert(f, buf, sizeof(buf), 'q') == EDIT_OK && strlen(buf) == max);
}

static void test_rules(void) {
    settings_t s;
    char       buf[64];
    cpc_rgb_t  c = 0;
    char       msg[48];

    // passphrase: minimum 6 kept; 5 refused and the old one stays
    defaults(&s);
    CHECK(edit_commit(EDIT_PASS, "12345", &s, NULL) == EDIT_TOO_SHORT && strcmp(s.passphrase, "cpc-home-test") == 0);
    CHECK(edit_commit(EDIT_PASS, "123456", &s, NULL) == EDIT_OK && strcmp(s.passphrase, "123456") == 0);
    CHECK(strstr(edit_status_text(EDIT_TOO_SHORT, EDIT_PASS, msg, sizeof(msg)), "6") != NULL);
    CHECK(strstr(edit_status_text(EDIT_FULL, EDIT_NICK, msg, sizeof(msg)), "15") != NULL);
    // venue ID may not be empty; nickname may (anonymous); zone (the beacon's position) may: "not placed" (0.3.0)
    defaults(&s);
    CHECK(edit_commit(EDIT_VENUE, "", &s, NULL) == EDIT_EMPTY && strcmp(s.venue_id, "home") == 0);
    s.pos_version = 3;
    CHECK(edit_commit(EDIT_ZONE, "", &s, NULL) == EDIT_OK && s.zone[0] == 0 && s.pos_version == 4);
    CHECK(edit_commit(EDIT_ZONE, "", &s, NULL) == EDIT_OK && s.pos_version == 4);  // unchanged: no new version
    CHECK(edit_commit(EDIT_ZONE, "d3", &s, NULL) == EDIT_OK && strcmp(s.zone, "D3") == 0 && s.pos_version == 5);
    CHECK(edit_commit(EDIT_ZONE, "1A", &s, NULL) == EDIT_BAD_ZONE && strcmp(s.zone, "D3") == 0 && s.pos_version == 5);
    CHECK(edit_commit(EDIT_ZONE, "A0", &s, NULL) == EDIT_BAD_ZONE && strcmp(s.zone, "D3") == 0);
    CHECK(strstr(edit_status_text(EDIT_BAD_ZONE, EDIT_ZONE, msg, sizeof(msg)), "D3") != NULL);
    // placing from the menu is checked, not saved
    CHECK(edit_commit(EDIT_PLACE, "aa12", &s, NULL) == EDIT_OK && strcmp(s.zone, "D3") == 0);
    CHECK(edit_commit(EDIT_PLACE, "", &s, NULL) == EDIT_OK);
    CHECK(edit_commit(EDIT_PLACE, "AAA1", &s, NULL) == EDIT_BAD_ZONE);
    edit_begin(EDIT_PLACE, &s, buf, sizeof(buf));
    CHECK(buf[0] == 0);
    strcpy(s.nickname, "zebra");
    CHECK(edit_commit(EDIT_NICK, "", &s, NULL) == EDIT_OK && s.nickname[0] == 0);
    // zone is stored upper case
    CHECK(edit_commit(EDIT_ZONE, "b12", &s, NULL) == EDIT_OK && strcmp(s.zone, "B12") == 0);
    // colours
    CHECK(edit_commit(EDIT_HEX, "#12aBef", &s, &c) == EDIT_OK && c == 0x12ABEF);
    CHECK(edit_commit(EDIT_HEX, "#12345", &s, &c) == EDIT_BAD_COLOUR);
    // control characters are refused, printable ones accepted
    buf[0] = 0;
    CHECK(edit_insert(EDIT_NICK, buf, sizeof(buf), '\n') == EDIT_BAD_CHAR && buf[0] == 0);
    CHECK(edit_insert(EDIT_NICK, buf, sizeof(buf), (char)0x7f) == EDIT_BAD_CHAR);
    CHECK(edit_insert(EDIT_NICK, buf, sizeof(buf), '~') == EDIT_OK && strcmp(buf, "~") == 0);
    // a small buffer is never overrun, whatever the field allows
    char small[4] = "";
    edit_status_t last;
    CHECK(type_n(EDIT_PASS, small, sizeof(small), 10, &last) == 3 && last == EDIT_FULL && strlen(small) == 3);
    // edit_copy never truncates
    char d[5] = "keep";
    CHECK(!edit_copy(d, sizeof(d), "toolong") && strcmp(d, "keep") == 0);
    CHECK(edit_copy(d, sizeof(d), "abcd") && strcmp(d, "abcd") == 0);
    // opening the editor loads the current value
    defaults(&s);
    edit_begin(EDIT_VENUE, &s, buf, sizeof(buf));
    CHECK(strcmp(buf, "home") == 0);
    edit_begin(EDIT_HEX, &s, buf, sizeof(buf));
    CHECK(strcmp(buf, "#") == 0);
}

// ---------------------------------------------------------------- beacon position (CPP 0.3.0)
static void test_position(void) {
    char z[CPC_ZONE_LEN], want[CPC_ZONE_LEN];
    const char* ok[] = {"A1", "d3", "D2", "aa12", "Z99"};
    for (size_t i = 0; i < sizeof(ok) / sizeof(ok[0]); i++) {
        CHECK(edit_parse_position(ok[i], z) == EDIT_OK);
        cpc_zone_set(want, ok[i]);
        CHECK(cpc_zone_eq(z, want) && cpc_zone_placed(z));
    }
    CHECK(edit_parse_position("", z) == EDIT_OK && !cpc_zone_placed(z) && !z[1] && !z[2] && !z[3]);
    const char* bad[] = {"1A", "A", "A0", "AAA1", "A100", "D-2", " D2"};
    for (size_t i = 0; i < sizeof(bad) / sizeof(bad[0]); i++) CHECK(edit_parse_position(bad[i], z) == EDIT_BAD_ZONE);

    // settings of 0.2.x: "D2" was the default for every beacon, so it is not taken as a real placement
    settings_t s;
    defaults(&s);
    settings_upgrade_v1(&s);
    CHECK(s.zone[0] == 0 && s.pos_version == 0);
    strcpy(s.zone, "B12");
    settings_upgrade_v1(&s);
    CHECK(strcmp(s.zone, "B12") == 0 && s.pos_version == 1);
    strcpy(s.zone, "HALL");  // allowed before 0.3.0: kept, nothing lost
    settings_upgrade_v1(&s);
    CHECK(strcmp(s.zone, "HALL") == 0 && s.pos_version == 1);
    s.zone[0] = 0;
    settings_upgrade_v1(&s);
    CHECK(s.zone[0] == 0 && s.pos_version == 0);

    // a painter does not put a second beacon on a cell another heard beacon already holds
    list_entry_t l[3] = {{0x10, "D3", -50, 1}, {0x20, "A1", -60, 2}, {0x30, "", -70, 1}};
    cpc_zone_set(z, "D3");
    CHECK(edit_position_taken(l, 3, 0x20, z) == 0x10);
    CHECK(edit_position_taken(l, 3, 0x10, z) == 0);  // the beacon itself
    cpc_zone_set(z, "A1");
    CHECK(edit_position_taken(l, 3, 0x30, z) == 0x20);
    cpc_zone_set(z, "C4");
    CHECK(edit_position_taken(l, 3, 0x30, z) == 0);
    memset(z, 0, sizeof(z));  // removing is never blocked, even with an unplaced beacon in the list
    CHECK(edit_position_taken(l, 3, 0x10, z) == 0);
    CHECK(edit_position_taken(l, 0, 0x10, z) == 0);
}

int main(void) {
    test_limits();
    test_max_and_too_long(EDIT_NICK, offsetof(settings_t, nickname), sizeof(((settings_t*)0)->nickname));
    test_max_and_too_long(EDIT_VENUE, offsetof(settings_t, venue_id), sizeof(((settings_t*)0)->venue_id));
    test_max_and_too_long(EDIT_PASS, offsetof(settings_t, passphrase), sizeof(((settings_t*)0)->passphrase));
    test_max_and_too_long(EDIT_ZONE, offsetof(settings_t, zone), sizeof(((settings_t*)0)->zone));
    test_rules();
    test_position();
    printf("%d editor checks, %d failed\n", checks, fails);
    return fails ? 1 : 0;
}
