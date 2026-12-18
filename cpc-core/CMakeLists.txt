# ESP-IDF component (the badge app). Desktop tests use the Makefile instead.
idf_component_register(SRCS src/cpc_crypto.c src/cpc_canvas.c src/cpc_discovery.c INCLUDE_DIRS include)
