idf_component_register(
    SRCS main.c edit.c btstate.c gfx.c gfx_badge.c view.c store.c ble_common.c ble_beacon.c ble_painter.c
    INCLUDE_DIRS "."
    PRIV_REQUIRES cpc-core badge-bsp bt nvs_flash esp_timer esp_mm esp_lcd fatfs esp_hw_support efuse esp_app_format)
