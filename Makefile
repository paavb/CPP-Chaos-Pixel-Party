# Run from the project root: make test   (or from elsewhere: make -C <project folder> test)
# make runs recipes in this Makefile's folder, and every path below is relative to it, so the project can live
# in any folder, spaces in its name included. (No absolute-path variables: GNU make splits them on spaces.)
#
# Release: make release  (= tools/build_badge.sh, then tools/package_release.py; needs ESP-IDF, see README)

.PHONY: test test-pages test-core test-badge test-installer test-appfs test-release preview syntax deps release
test: test-release test-core test-badge test-installer test-appfs test-pages preview

test-release:     # release.json is the only version source; packaging and its refusals
	python3 tools/release.py check
	python3 tools/test_release.py

test-core:        # CPC core, also under AddressSanitizer/UBSan
	$(MAKE) -C cpc-core test asan

test-badge:       # badge app parts that run on a PC (text editor limits)
	$(MAKE) -C cpc-badge-app/test test

test-installer: deps   # installer: plan, interruptions, session flow, flashMd5sum faults, read-only hw test, binaries and versions
	cd cpc-installer && node test/plan.test.mjs
	cd cpc-installer && node test/interrupt.test.mjs
	cd cpc-installer && node test/modules.test.mjs
	cd cpc-installer && node test/session.test.mjs
	cd cpc-installer && node test/md5check.test.mjs
	cd cpc-installer && node test/serial.test.mjs
	cd cpc-installer && node test/snapshot.test.mjs
	cd cpc-installer && node test/md5timeout.test.mjs
	cd cpc-installer && node test/hwtest.test.mjs
	cd cpc-installer && node test/release.test.mjs

test-pages:       # installer pages in headless Chromium: no module errors, buttons reach their handlers (no serial port)
	python3 cpc-installer/test/pages_browser.py

test-appfs: test-installer   # the written images, read back with the AppFS project's own reader
	python3 cpc-installer/test/verify_appfs.py

preview:          # renders the badge screens to tools/out/
	$(MAKE) -C tools preview

syntax:           # badge sources compiled against the real ESP-IDF/NimBLE/ESP-Hosted/BSP headers (~100 MB once)
	tools/syntax_check.sh

deps:
	@test -f third_party/tanmatsu-launcher/components/appfs/tools/appfs.py -a -d third_party/why2025-tanmatsu/docs || tools/get_deps.sh

release:          # build the badge app and put it into the installer site (cpc-installer/firmware/)
	tools/build_badge.sh
	python3 tools/package_release.py --notes "Chaos Paint Canvas $$(python3 tools/release.py show | cut -d' ' -f1)"
