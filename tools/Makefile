CFLAGS ?= -std=gnu99 -O1 -Wall -Wextra -Werror -Wno-unused-parameter
INC    := -I../cpc-core/include -I../cpc-badge-app/main
SRC    := preview.c ../cpc-badge-app/main/view.c ../cpc-badge-app/main/menu.c ../cpc-badge-app/main/edit.c ../cpc-badge-app/main/btstate.c ../cpc-badge-app/main/gfx.c \
          ../cpc-core/src/cpc_crypto.c ../cpc-core/src/cpc_canvas.c ../cpc-core/src/cpc_discovery.c
preview: $(SRC)
	@mkdir -p build out out/40x36
	$(CC) $(CFLAGS) $(INC) $(SRC) -o build/preview
	./build/preview out 2
	./build/preview out/40x36 1
