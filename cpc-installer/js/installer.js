// CPP web flasher page: puts the Chaos Pixel Party app (formerly Chaos Paint Canvas, CPC) into the app storage (AppFS) of a WHY2025 badge that runs
// the Tanmatsu launcher, over the badge's side USB-C port (CH340 serial) with esptool-js and Web Serial.
// The work itself is in session.js (verified reads, plan, confirmation, writes, read-back) and plan.js (the
// safety rules). It writes only inside the AppFS partition; never the bootloader, partition table, launcher, NVS,
// /int or the ESP32-C6, and never erases the whole chip.
import { ESPLoader, Transport } from "../vendor/esptool-js/esptool.js";
import { ZipWriter } from "./zip.js";
import { CPC_APP, sdFiles } from "./plan.js";
import { RELEASE } from "./version.js";
import { checkManifestShape, checkPublished, checkOwnBuild } from "./release_check.js";
import { install, remove, inspect } from "./session.js";
import { explain } from "./messages.js";
import { parseSnapshot, pixelAt, paintedCells } from "./snapshot.js";
import { requireStub } from "./flashio.js";

const $ = (id) => document.getElementById(id);
const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(2) + " MB" : Math.round(n / 1024) + " KB");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port = null, busy = false, writing = false, portLost = false;
let image = null;   // { data, name, version, revision, md5, sha256, source }
let manifest = null;

// ---------------------------------------------------------------- log, status
const logEl = $("log");
function log(s) { logEl.appendChild(document.createTextNode(s + "\n")); logEl.scrollTop = logEl.scrollHeight; }
const terminal = { clean() {}, writeLine(s) { if (!/^Writing at 0x/.test(s)) log(s); }, write(s) { logEl.appendChild(document.createTextNode(s)); } };
function status(text, kind = "", steps = []) {
  const el = $("status");
  el.textContent = text;
  el.className = "status " + kind;
  const ol = $("status-steps");
  ol.textContent = "";
  for (const s of steps) {
    const li = document.createElement("li");
    if (s.startsWith("$ ")) {  // a command to copy (never run by this page)
      const code = document.createElement("code");
      code.textContent = s.slice(2);
      li.className = "cmd";
      li.appendChild(code);
    } else li.textContent = s;
    ol.appendChild(li);
  }
  ol.hidden = !steps.length;
}
function progress(f) { $("bar").style.width = Math.round(f * 100) + "%"; }

// Closing the tab or reloading while writing: ask first.
window.addEventListener("beforeunload", (e) => { if (writing) { e.preventDefault(); e.returnValue = ""; } });
if ("serial" in navigator)
  navigator.serial.addEventListener("disconnect", (e) => { if (e.target === port) { portLost = true; if (!busy) status("The badge was unplugged. Plug it in and choose the port again.", "bad"); port = null; setButtons(); } });

// ---------------------------------------------------------------- the app image
function showImage() {
  $("img-name").textContent = `${image.name} · version ${image.version} · revision ${image.revision}`;
  $("img-size").textContent = kb(image.data.length);
  $("img-md5").textContent = image.md5;
  $("img-sha").textContent = image.sha256;
  $("img-info").hidden = false;
}

async function loadManifest() {
  $("this-release").textContent = `${RELEASE.version} (revision ${RELEASE.revision})`;
  try {
    const r = await fetch("firmware/manifest.json", { cache: "no-cache" });
    if (!r.ok) throw new Error(String(r.status));
    manifest = checkManifestShape(await r.json());
    $("release").textContent = `Published build: version ${manifest.version} (revision ${manifest.revision}), ${manifest.date}` +
      (manifest.commit ? `, commit ${manifest.commit}` : "") + ".";
    $("use-release").hidden = false;
    $("notes").textContent = manifest.notes || "";
    $("rel-files").textContent = `${manifest.file}  ${manifest.size} bytes\nMD5     ${manifest.md5}\nSHA-256 ${manifest.sha256}`;
  } catch (e) {
    manifest = null;
    $("release").textContent = e && e.name === "ImageError" ? e.message :
      "No published build on this site yet. Build the app (see the README) and choose build/why2025/application.bin below.";
  }
}

$("use-release").addEventListener("click", async () => {
  try {
    status("Downloading the app…");
    const r = await fetch("firmware/" + manifest.file, { cache: "no-cache" });
    if (!r.ok) throw new Error(`download failed (${r.status})`);
    const data = new Uint8Array(await r.arrayBuffer());
    const c = await checkPublished(data, manifest);
    image = { data, name: manifest.file, version: c.version, revision: manifest.revision, md5: c.md5, sha256: c.sha256, source: "release" };
    showImage();
    status("App checked (size, SHA-256, MD5, built-in hash, version) and ready to install.", "ok");
  } catch (e) { image = null; $("img-info").hidden = true; status(e.message || String(e), "bad"); }
  setButtons();
});

$("pick-file").addEventListener("change", async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const data = new Uint8Array(await f.arrayBuffer());
    const c = await checkOwnBuild(data);
    image = { data, name: f.name, version: c.version, revision: RELEASE.revision, md5: c.md5, sha256: c.sha256, source: "file" };
    showImage();
    status("App checked (structure, built-in hash, version) and ready to install.", "ok");
  } catch (e) { image = null; $("img-info").hidden = true; status(e.message || String(e), "bad"); }
  setButtons();
});

// ---------------------------------------------------------------- confirmation panel
export function confirmPanel(s) {
  return new Promise((resolve) => {
    const box = $("confirm");
    const dl = $("confirm-list");
    dl.textContent = "";
    const row = (k, v) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; dl.append(dt, dd); };
    $("confirm-title").textContent = s.action === "remove" ? "Remove CPP from this badge?" :
      s.action === "update" ? "Update CPP on this badge?" : "Install CPP on this badge?";
    if (s.action !== "install") row("Installed now", `version ${s.currentVersion}, revision ${s.currentRevision}`);
    if (s.action !== "remove") {
      row("Will be installed", `version ${s.newVersion}, revision ${s.newRevision}`);
      if (s.note) row("Note", s.note);
      row("Space needed", `${kb(s.needBytes)} of ${kb(s.freeBytes)} free in app storage`);
    }
    row("Apps that stay", s.kept.length ? s.kept.join(", ") : "none installed");
    row("Written to flash", s.regions.map((r) => `${r.from}–${r.to}  ${r.what}`).join("\n"));
    row("Never written", "bootloader, partition table, launcher, NVS (WiFi), /int files, ESP32-C6 radio firmware");
    $("confirm-go").textContent = s.action === "remove" ? "Remove CPP" : s.action === "update" ? "Update CPP" : "Install CPP";
    box.hidden = false;
    box.scrollIntoView({ block: "center" });
    const done = (v) => { box.hidden = true; $("confirm-go").onclick = $("confirm-cancel").onclick = null; resolve(v); };
    $("confirm-go").onclick = () => done(true);
    $("confirm-cancel").onclick = () => done(false);
  });
}

// ---------------------------------------------------------------- one esptool session
async function session(work) {
  if (busy || !port) return;
  busy = true; portLost = false; setButtons(); progress(0);
  const debug = Number(new URLSearchParams(location.search).get("debug") || 0);
  const transport = new Transport(port, debug >= 2);
  const loader = new ESPLoader({ transport, baudrate: 115200, romBaudrate: 115200, terminal, debugLogging: debug >= 1 });
  let stage = "connect";
  const ui = {
    stage: (s) => { stage = s; writing = s === "write" || s === "verify"; if (s === "write") status("Writing… do not unplug the badge or close this tab."); if (s === "verify") status("Checking what was written…"); },
    confirm: (s) => { status("Check the details and confirm."); return confirmPanel(s); },
    progress, log,
  };
  try {
    status("Connecting to the badge…");
    await loader.main("default_reset");
    if (loader.chip.CHIP_NAME !== "ESP32-P4") {
      const e = new Error(`Found an ${loader.chip.CHIP_NAME} on this port, not the badge's ESP32-P4. Use the USB-C port on the badge's side.`);
      e.code = "PLAN_WRONG_CHIP";
      throw e;
    }
    requireStub(loader);  // verified reads and checksums need esptool's flasher stub; ROM mode is refused
    await work(loader, ui);
  } catch (e) {
    const m = explain(portLost ? Object.assign(new Error("The device has been lost"), { cause: e }) : e, stage,
      { userAgent: navigator.userAgent });
    status(m.title, "bad", m.steps);
    log("ERROR (" + stage + "): " + m.raw);
  } finally {
    writing = false;
    try {  // restart into the launcher: pull EN low and let go (as the WHY2025 web flasher does)
      await transport.setSignals(false, true); await sleep(100); await transport.setSignals(false, false);
    } catch (_) { /* port gone */ }
    try { await transport.disconnect(); } catch (_) { /* closed */ }
    busy = false; setButtons();
  }
}

function showApps(apps) {
  const ul = $("installed");
  ul.textContent = "";
  for (const a of apps) {
    const li = document.createElement("li");
    li.textContent = `${a.title || a.slug}  (${a.slug}, revision ${a.version}, ${kb(a.size)})`;
    if (a.slug === CPC_APP.slug) li.className = "cpc";
    ul.appendChild(li);
  }
  if (!apps.length) { const li = document.createElement("li"); li.className = "muted"; li.textContent = "no apps installed"; ul.appendChild(li); }
  $("badge-info").hidden = false;
}

$("do-check").addEventListener("click", () => session(async (loader, ui) => {
  ui.stage("read");
  const st = await inspect(loader);
  showApps(st.apps);
  $("free").textContent = `${kb(st.free)} free in app storage`;
  status(st.cpc ? `${st.cpc.title || CPC_APP.title} ${st.cpcVersion || "(version unknown)"}, revision ${st.cpc.version} is installed. Nothing was written.` :
    "CPP is not installed yet. Nothing was written.", "ok");
}));

$("do-install").addEventListener("click", () => session(async (loader, ui) => {
  const r = await install(loader, image, ui);
  if (r.cancelled) { status("Cancelled. Nothing was written.", "ok"); return; }
  showApps(r.apps);
  $("free").textContent = "";
  progress(1);
  status(`Done: CPP ${image.version} (revision ${image.revision}) ${r.summary.action === "update" ? "updated" : "installed"} and ` +
    `checked. The badge restarts into the launcher: open Apps → ${CPC_APP.title}.`, "ok");
}));

$("do-remove").addEventListener("click", () => session(async (loader, ui) => {
  const r = await remove(loader, ui);
  if (r.notInstalled) { status("CPP was not installed. Nothing was written.", "ok"); return; }
  if (r.cancelled) { status("Cancelled. Nothing was written.", "ok"); return; }
  showApps(r.apps);
  status("CPP removed and checked. Other apps and saved artwork (/int/cpc) stay. The badge restarts into the launcher.", "ok");
}));

// ---------------------------------------------------------------- SD card ZIP
$("do-zip").addEventListener("click", async () => {
  try {
    const meta = await (await fetch("firmware/metadata.json", { cache: "no-cache" })).json();
    if (meta.version !== image.version || meta.application.some((a) => a.revision !== image.revision))
      throw new Error(`firmware/metadata.json is for ${meta.version}, the app is ${image.version}: the site is half updated.`);
    const exe = meta.application[0].executable;
    const icons = {};
    for (const n of ["icon16.png", "icon32.png", "icon64.png", "LICENSE"])
      icons[n] = new Uint8Array(await (await fetch("firmware/" + n)).arrayBuffer());
    const zip = new ZipWriter();
    for (const [path, bytes] of sdFiles(meta, icons, exe, image.data)) zip.add(path, bytes);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(zip.blob());
    a.download = `cpc-${image.version}-sd-card.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    status("ZIP downloaded: unpack it in the top folder of the SD card (it makes apps/…).", "ok");
  } catch (e) { status("ZIP failed: " + (e.message || e), "bad"); }
});

// ---------------------------------------------------------------- wiring
function setButtons() {
  const ready = !!port && !busy;
  $("do-check").disabled = !ready;
  $("do-remove").disabled = !ready;
  $("do-install").disabled = !ready || !image;
  $("do-zip").disabled = !image || busy;
  $("connect").disabled = busy;
  $("pick-file").disabled = busy;
  $("use-release").disabled = busy;
}

$("connect").addEventListener("click", async () => {
  try {
    port = await navigator.serial.requestPort();
    const i = port.getInfo();
    const id = i.usbVendorId ? ` (USB ${i.usbVendorId.toString(16).padStart(4, "0")}:${i.usbProductId.toString(16).padStart(4, "0")})` : "";
    $("port-state").textContent = "Port chosen" + id + (i.usbVendorId === 0x1a86 ? " · CH340, the side port ✓" : "");
    status("Badge port chosen.", "ok");
  } catch (e) {
    const m = explain(e, "connect", { userAgent: navigator.userAgent });  // chooser closed, blocked...
    status(m.title, "bad", m.steps.slice(1));
  }
  setButtons();
});

// ---------------------------------------------------------------- Current Drawing Status (read-only)
$("snap-file").addEventListener("change", async (ev) => {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  const st = $("snap-status");
  $("snap-view").hidden = true;
  try {
    const s = parseSnapshot(new Uint8Array(await f.arrayBuffer()));
    const cv = $("snap-canvas"), cell = Math.floor(Math.min(640 / s.w, 576 / s.h));
    cv.width = s.w * cell;
    cv.height = s.h * cell;
    const g = cv.getContext("2d");
    for (let y = 0; y < s.h; y++)
      for (let x = 0; x < s.w; x++) {
        g.fillStyle = "#" + pixelAt(s, x, y).toString(16).padStart(6, "0");
        g.fillRect(x * cell, y * cell, cell, cell);
      }
    const dl = $("snap-info");
    dl.textContent = "";
    const row = (k, v) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; dl.append(dt, dd); };
    row("Shows", "the last SAVED drawing (not the live canvas)");
    row("Zone", s.zone || "--");
    row("Venue token", s.venueToken.toString(16).padStart(8, "0"));
    row("Saved at sequence", String(s.headSeq));
    row("Canvas", `${s.w} × ${s.h} cells, ${paintedCells(s)} drawn`);
    row("File", `${f.name}, ${f.size} bytes, last changed ${new Date(f.lastModified).toLocaleString()}`);
    row("Checks", "CPCZ format 1, CRC32 correct");
    $("snap-view").hidden = false;
    st.textContent = "Drawing loaded (read-only).";
    st.className = "ok";
  } catch (e) {
    st.textContent = e.message;
    st.className = "bad";
  }
});

if (!("serial" in navigator)) {
  $("unsupported").hidden = false;
  $("connect").disabled = true;
  const m = explain(Object.assign(new Error("no Web Serial"), { code: "NO_WEB_SERIAL" }), "connect");
  status(m.title, "bad", m.steps.slice(1));
}
$("slug").textContent = CPC_APP.slug;
loadManifest();
setButtons();
