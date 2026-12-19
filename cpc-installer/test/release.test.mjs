// Release consistency and binary validation:
//  - release.json is the only version source: its copies and the ESP-IDF build read it;
//  - installer, packaging script and build script use the same size limit;
//  - the installer's validator (JS) and the packaging validator (Python) give the same verdict on the same
//    damaged images, and on every real WHY2025 P4 image when the upstream repository is in third_party/;
//  - published builds must match their manifest; own builds must have this release's version.
import { readFileSync, writeFileSync, mkdtempSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createHash, webcrypto } from "node:crypto";
import { validateImage, ImageError } from "../js/esp_image.js";
import { MAX_APP_SIZE } from "../js/limits.js";
import { RELEASE } from "../js/version.js";
import { checkPublished, checkOwnBuild, checkManifestShape } from "../js/release_check.js";
import { rootDir, makeImage, ok, count } from "./helpers.mjs";

const subtle = webcrypto.subtle;
const py = (args, input) => spawnSync("python3", args, { cwd: rootDir, encoding: "utf8", input });
const json = (p) => JSON.parse(readFileSync(join(rootDir, p), "utf8"));
const rejects = async (fn, re, what) => {
  try { await fn(); } catch (e) { ok(e instanceof ImageError && re.test(e.message), `${what}: ${e.message}`); return; }
  ok(false, `${what}: accepted`);
};

// ---------------------------------------------------------------- one version source
const rel = json("release.json");
ok(Object.keys(rel).sort().join() === "revision,version", "release.json has exactly version and revision");
ok(rel.version === "0.3.0" && rel.revision === 1, "release CPP 0.3.0, revision 1 (pinned on purpose: changing it is a deliberate edit)");
ok(RELEASE.version === rel.version && RELEASE.revision === rel.revision, "installer version.js = release.json");
ok(json("cpc-installer/package.json").version === rel.version, "package.json = release.json");
const meta = json("cpc-badge-app/metadata/metadata.json");
ok(meta.version === rel.version && meta.application.every((a) => a.revision === rel.revision), "metadata.json = release.json");
const chk = py(["tools/release.py", "check"]);
ok(chk.status === 0, "tools/release.py check: " + chk.stdout + chk.stderr);
const cmake = readFileSync(join(rootDir, "cpc-badge-app/CMakeLists.txt"), "utf8");
ok(/string\(JSON PROJECT_VER GET "\$\{CPC_RELEASE_JSON\}" version\)/.test(cmake) && /release\.json/.test(cmake), "ESP-IDF PROJECT_VER from release.json");
ok(/CPC_REVISION=\$\{CPC_REVISION\}/.test(cmake), "revision passed to the badge app");
// 0.1.1 and 0.1.2 were internal labels before 0.1.0; 0.1.1 is now the real next release, 0.1.2 must not appear.
const verJs = readFileSync(join(rootDir, "cpc-installer/js/version.js"), "utf8");
ok(verJs.includes(`version: "${rel.version}", revision: ${rel.revision}`) && !/\b0\.1\.2\b/.test(verJs),
  "installer version.js = release.json, no old internal label 0.1.2");

// ---------------------------------------------------------------- one size limit
const pyMax = Number(py(["-c", "import sys; sys.path.insert(0,'tools'); import esp_image; print(esp_image.MAX_APP_SIZE)"]).stdout.trim());
const sh = readFileSync(join(rootDir, "tools/build_badge.sh"), "utf8");
const shLimit = /-ge \$\(\((\d+) \* (\d+)\)\)/.exec(sh);
ok(MAX_APP_SIZE === 3276799 && pyMax === MAX_APP_SIZE, `JS ${MAX_APP_SIZE} = Python ${pyMax}`);
ok(shLimit && Number(shLimit[1]) * Number(shLimit[2]) - 1 === MAX_APP_SIZE, "build_badge.sh refuses from MAX_APP_SIZE + 1");

// ---------------------------------------------------------------- damaged images: JS and Python agree
const good = makeImage(400_000, 7, rel.version);
const segEnd = good.length - 33;
const variants = {
  valid: good,
  empty: new Uint8Array(0),
  tiny: good.slice(0, 40),
  "no 0xE9": (() => { const d = good.slice(); d[0] = 0; return d; })(),
  "ESP32-C6 image": (() => { const d = good.slice(); d[12] = 13; return d; })(),
  "too big": makeImage(MAX_APP_SIZE + 200, 8, rel.version),
  "cut by 1 byte": good.slice(0, good.length - 1),
  "cut by 32 bytes": good.slice(0, good.length - 32),
  "cut in half": good.slice(0, good.length >> 1),
  "extra bytes": (() => { const d = new Uint8Array(good.length + 16); d.set(good); return d; })(),
  "flipped data byte": (() => { const d = good.slice(); d[5000] ^= 1; return d; })(),
  "flipped checksum": (() => { const d = good.slice(); d[segEnd] ^= 1; return d; })(),
  "flipped SHA-256": (() => { const d = good.slice(); d[d.length - 1] ^= 1; return d; })(),
  "data and SHA both changed": (() => {  // checksum still catches it
    const d = good.slice(); d[6000] ^= 4;
    d.set(createHash("sha256").update(d.subarray(0, segEnd + 1)).digest(), segEnd + 1); return d; })(),
  "no hash appended": (() => { const d = good.slice(); d[23] = 0; return d; })(),
  "no app description (bootloader)": (() => { const d = good.slice(); d[32] = 0; return d; })(),
  "0 segments": (() => { const d = good.slice(); d[1] = 0; return d; })(),
  "200 segments": (() => { const d = good.slice(); d[1] = 200; return d; })(),
};
const tmp = mkdtempSync(join(tmpdir(), "cpc image "));  // a space on purpose
for (const [name, data] of Object.entries(variants)) {
  let jsOk = true, msg = "";
  try { await validateImage(data, subtle); } catch (e) { jsOk = false; msg = e.message; ok(e instanceof ImageError, `${name}: ImageError`); }
  const f = join(tmp, "img.bin");
  writeFileSync(f, data);
  const r = py(["tools/esp_image.py", f]);
  ok(jsOk === (name === "valid"), `${name}: JS verdict ${jsOk} (${msg})`);
  ok((r.status === 0) === jsOk, `${name}: Python agrees (${r.stdout.trim()})`);
}

// ---------------------------------------------------------------- real WHY2025 images (third_party, fetched by tools/get_deps.sh)
const fw = join(rootDir, "third_party", "why2025-tanmatsu", "docs", "firmware");
if (existsSync(fw)) {
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  let apps = 0, boot = 0;
  for (const f of walk(fw).filter((p) => p.endsWith(".bin"))) {
    const d = new Uint8Array(readFileSync(f));
    if (d.length < 64 || d[0] !== 0xe9 || (d[12] | (d[13] << 8)) !== 18) continue;
    let jsOk = true;
    try { await validateImage(d, subtle); } catch { jsOk = false; }
    const isBoot = f.endsWith("bootloader.bin");
    ok(jsOk === !isBoot, `real image ${f}: ${jsOk ? "accepted" : "refused"}`);
    ok((py(["tools/esp_image.py", f]).status === 0) === jsOk, `real image ${f}: Python agrees`);
    isBoot ? boot++ : apps++;
  }
  ok(apps >= 30 && boot === 2, `real corpus: ${apps} apps accepted, ${boot} bootloaders refused`);
  console.log(`real WHY2025 images: ${apps} apps accepted, ${boot} bootloaders refused, JS and Python agree`);
} else {
  console.log("SKIPPED real WHY2025 images: run tools/get_deps.sh (make test does)");
}

// ---------------------------------------------------------------- app identity (docs/APP_IDENTITY.md)
{
  const { CPC_APP } = await import("../js/plan.js");
  const slug = CPC_APP.slug;
  ok(slug === "io.github.chaospaintcanvas.cpc", "the recorded slug");
  ok(/^[a-z0-9]+(\.[a-z0-9-]+)+$/.test(slug), "reverse-DNS, lower case, safe as a folder name");
  ok(new TextEncoder().encode(slug).length <= 47, "fits AppFS's 48-byte name field with its NUL");
  ok(new TextEncoder().encode(CPC_APP.title).length <= 63, "title fits the 64-byte title field");
  const ident = readFileSync(join(rootDir, "docs/APP_IDENTITY.md"), "utf8");
  ok(ident.includes(slug), "decision recorded in docs/APP_IDENTITY.md");
  const src = ["cpc-installer/js/installer.js", "cpc-installer/js/session.js", "tools/package_release.py"]
    .map((p) => readFileSync(join(rootDir, p), "utf8")).join("\n");
  ok(!src.includes("io.github.") || false, "the slug is defined once (plan.js), not copied");
  const sd = join(rootDir, "third_party", "why2025-tanmatsu", "docs", "firmware", "sd");
  if (existsSync(sd)) {
    const known = readdirSync(sd);
    ok(known.length > 20 && !known.includes(slug) && !known.some((k) => /chaos.?paint/i.test(k)), `no clash with ${known.length} known WHY2025 apps`);
  }
}

// ---------------------------------------------------------------- what the badge app itself may write at run time
{
  const dir = join(rootDir, "cpc-badge-app", "main");
  const src = readdirSync(dir).filter((n) => n.endsWith(".c")).map((n) => readFileSync(join(dir, n), "utf8")).join("\n");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");  // calls, not comments
  const forbidden = ["esp_partition_write", "esp_partition_erase", "esp_ota_", "esp_hosted_slave_ota", "esp_hosted_ota",
    "nvs_flash_erase", "esp_flash_write", "esp_flash_erase", "spi_flash_write", "spi_flash_erase", "appfs",
    "esp_wifi_set_config", "esp_wifi_restore", "esp_wifi_start"];
  for (const f of forbidden)
    ok(!new RegExp("\\b" + f + "\\w*\\s*\\(", "i").test(code), `badge app never calls ${f}* (C6 firmware, partitions, AppFS, WiFi)`);
  const nvs = [...src.matchAll(/nvs_open\("([^"]+)"/g)].map((m) => m[1]);
  ok(nvs.length > 0 && nvs.every((n) => n === "cpc"), "NVS: only its own namespace 'cpc'");
  ok(/"\/int\/cpc\/%08lx_%s\.%s"/.test(src) && !/fopen\("\/(?!int\/cpc)/.test(src), "files: only under /int/cpc");
  // 0.1.1: the only other place is the beacon's explicit "Export saved drawing to SD card": /sd/cpc/, and the
  // card is only mounted, never formatted. Every absolute path literal in the code is one of these.
  const paths = [...code.matchAll(/"(\/(?:int|sd)[^"]*)"/g)].map((m) => m[1]);
  ok(paths.length > 0 && paths.every((p) => p === "/int" || p === "/sd" || p.startsWith("/int/cpc") || p.startsWith("/sd/cpc")),
    `file paths only /int/cpc and /sd/cpc (${[...new Set(paths)].join(", ")})`);
  ok(!/\bbsp_storage_format\s*\(|\bbsp_storage_mount_advanced\s*\(|format_if_mount_failed\s*=\s*true|\bunlink\s*\(\s*"\/sd/.test(code),
    "never formats storage, never mounts with auto-format, never deletes on the SD card");
  ok(/store_export_snapshot/.test(code) && /MI_EXPORT/.test(src), "SD export only through the explicit menu action (menu entry MI_EXPORT, 0.3.0)");
}

// ---------------------------------------------------------------- published build against its manifest
const pub = makeImage(300_000, 9, rel.version);
const man = {
  version: rel.version, revision: rel.revision, date: "2026-12-15", commit: "", file: "cpc-why2025.bin",
  size: pub.length, md5: createHash("md5").update(pub).digest("hex"), sha256: createHash("sha256").update(pub).digest("hex"), notes: "",
};
const res = await checkPublished(pub, man, subtle);
ok(res.version === rel.version && res.sha256 === man.sha256, "matching build accepted");
await rejects(() => checkPublished(pub, { ...man, size: man.size + 1 }, subtle), /bytes, the release says/, "size mismatch");
await rejects(() => checkPublished(pub.slice(0, -10), man, subtle), /bytes, the release says/, "truncated download");
await rejects(() => checkPublished(pub, { ...man, sha256: "0".repeat(64) }, subtle), /SHA-256 mismatch/, "SHA-256 mismatch");
await rejects(() => checkPublished(pub, { ...man, md5: "0".repeat(32) }, subtle), /MD5 mismatch/, "MD5 mismatch");
await rejects(() => checkPublished(pub, { ...man, version: "9.9.9" }, subtle), /this installer is for/, "manifest of another release");
await rejects(() => checkPublished(pub, { ...man, revision: rel.revision + 1 }, subtle), /this installer is for/, "manifest with another revision");
await rejects(() => checkPublished(pub, { ...man, sha256: "xyz" }, subtle), /damaged: sha256/, "damaged manifest");
await rejects(() => checkPublished(pub, null, subtle), /missing/, "no manifest");
const wrongInside = makeImage(300_000, 9, "0.0.9");
await rejects(() => checkPublished(wrongInside, { ...man, size: wrongInside.length,
  md5: createHash("md5").update(wrongInside).digest("hex"), sha256: createHash("sha256").update(wrongInside).digest("hex") }, subtle),
  /inside says version 0.0.9/, "binary of another version behind a correct-looking manifest");
ok(checkManifestShape(man) === man, "manifest shape");

// ---------------------------------------------------------------- own build
ok((await checkOwnBuild(pub, subtle)).version === rel.version, "own build of this version accepted");
await rejects(() => checkOwnBuild(makeImage(300_000, 9, "0.1.2"), subtle), /built as version "0.1.2"/, "own build of another version");
await rejects(() => checkOwnBuild(variants["flipped SHA-256"], subtle), /SHA-256 mismatch/, "damaged own build");

console.log(`release and binary tests: all passed (${count()} checks)`);
