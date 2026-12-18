CC     ?= cc
CFLAGS ?= -std=c99 -O2 -Wall -Wextra -Werror -Wno-unused-parameter
SRC    := src/cpc_crypto.c src/cpc_canvas.c src/cpc_discovery.c

.PHONY: test asan clean
test: build/test_core
	./build/test_core

build/test_core: $(SRC) tests/test_core.c include/cpc/cpc.h
	@mkdir -p build
	$(CC) $(CFLAGS) -Iinclude $(SRC) tests/test_core.c -o $@

asan:
	@mkdir -p build
	$(CC) -std=c99 -g -O1 -Wall -Wextra -fsanitize=address,undefined -fno-omit-frame-pointer -Iinclude $(SRC) tests/test_core.c -o build/test_asan
	./build/test_asan

clean:
	rm -rf build
