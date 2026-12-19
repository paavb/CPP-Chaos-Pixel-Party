#!/usr/bin/env python3
"""Reads the AppFS images written by plan.test.mjs with the AppFS project's own reader (appfs.py from
badgeteam/appfs, as vendored in the Tanmatsu launcher) and compares the extracted apps byte for byte."""
import os, sys, tempfile
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(os.path.dirname(here))
# Directory with appfs.py: argument, $APPFS_TOOLS, or third_party/ as fetched by tools/get_deps.sh.
tools = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("APPFS_TOOLS")
         or os.path.join(root, "third_party", "tanmatsu-launcher", "components", "appfs", "tools"))
if not os.path.isfile(os.path.join(tools, "appfs.py")):
    sys.exit(f"appfs.py not found in {tools}: run tools/get_deps.sh first")
for name in ("appfs-after-update.bin", "appfs-after-remove.bin", "expect-cpc.bin", "expect-other.bin",
             "appfs-fragmented.bin", "expect-fragmented-cpc.bin"):
    if not os.path.isfile(os.path.join(here, "out", name)):
        sys.exit(f"{name} missing in {os.path.join(here, 'out')}: run plan.test.mjs and interrupt.test.mjs first")
sys.path.insert(0, tools)
import appfs
def extract(img):
    data = open(img, "rb").read()
    tmp = tempfile.mkdtemp()
    cwd = os.getcwd(); os.chdir(tmp)
    os.makedirs("output", exist_ok=True)
    appfs.AppFS(data).extract_files()
    os.chdir(cwd)
    return {f: open(os.path.join(tmp, "output", f), "rb").read() for f in os.listdir(os.path.join(tmp, "output"))}
files = extract(os.path.join(here, "out/appfs-after-update.bin"))
names = sorted(files)
print("extracted:", names)
cpc = [f for f in names if "chaospaintcanvas" in f]
ssh = [f for f in names if "sshterm" in f]
assert len(cpc) == 1 and len(ssh) == 1, names
assert files[cpc[0]] == open(os.path.join(here, "out/expect-cpc.bin"), "rb").read(), "CPC data differs"
assert files[ssh[0]] == open(os.path.join(here, "out/expect-other.bin"), "rb").read(), "other app data differs"
after = extract(os.path.join(here, "out/appfs-after-remove.bin"))
assert not any("chaospaintcanvas" in f for f in after) and any("sshterm" in f for f in after), sorted(after)
frag = extract(os.path.join(here, "out/appfs-fragmented.bin"))
fc = [f for f in frag if "chaospaintcanvas" in f]
assert len(fc) == 1 and frag[fc[0]] == open(os.path.join(here, "out/expect-fragmented-cpc.bin"), "rb").read(), \
    "fragmented CPC differs"
assert any("other" in f for f in frag), sorted(frag)
print("AppFS reference reader: images valid, data identical (also a fragmented page chain)")
