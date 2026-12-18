// Web Serial glue for hwtest.html: the read-only flashMd5sum test. Imports nothing that writes (no session.js,
// no appfs.js). The guard from readonly.js is installed before esptool talks to the badge.
import { ESPLoader, Transport } from "../vendor/esptool-js/esptool.js";
import { guardReadOnly } from "./readonly.js";
import { runMd5Probe, HWTEST_CODE_ID } from "./hwtest.js";
import { CHECKSUM_CODE_ID } from "./flashio.js";

// Must equal hwtest.js / flashio.js (a stale cached copy of one of them shows up here).
const PAGE_CODE_ID = "md5-timeout-8000-settle-250-diag-1";
const codeIds = { page: PAGE_CODE_ID, hwtest: HWTEST_CODE_ID, flashio: CHECKSUM_CODE_ID };
const mixedCode = new Set(Object.values(codeIds)).size !== 1;
import { RELEASE } from "./version.js";
import { classifySerial } from "./serial.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let report = null;

function log(text) {
  $("log").textContent += text + "\n";
  $("log").scrollTop = $("log").scrollHeight;
}
const terminal = { clean() {}, writeLine: (t) => log(t), write: (t) => log(t) };

function result(text, cls, steps = []) {
  const el = $("result");
  el.textContent = text;
  el.className = "note " + cls;
  el.hidden = false;
  const ol = $("steps");
  ol.textContent = "";
  for (const s of steps) {
    const li = document.createElement("li");
    if (s.startsWith("$ ")) { const c = document.createElement("code"); c.textContent = s.slice(2); li.className = "cmd"; li.appendChild(c); }
    else li.textContent = s;
    ol.appendChild(li);
  }
  ol.hidden = !steps.length;
}

// Port problems (permission, in use, wrong port...) explained; commands are only shown, never run.
function serialProblem(e) {
  const s = classifySerial(e, { userAgent: navigator.userAgent, stage: "connect" });
  if (s) result(s.title + " Nothing was read or written.", "bad", s.steps);
  return !!s;
}

async function run() {
  if (mixedCode) {
    result("The test files are from different versions (" + JSON.stringify(codeIds) + "). Reload the page with " +
      "Ctrl+Shift+R (or clear the browser cache) and check that all files come from the same download. Nothing was " +
      "read or written.", "bad");
    return;
  }
  $("run").disabled = true;
  $("download").disabled = true;
  $("log").textContent = "";
  $("result").hidden = true;
  log(`Code: ${JSON.stringify(codeIds)}`);
  let port;
  try {
    port = await navigator.serial.requestPort({ filters: [{ usbVendorId: 0x1a86 }] });
  } catch (e) {
    serialProblem(e);
    $("run").disabled = false;
    return;
  }
  const transport = new Transport(port, false);
  const loader = new ESPLoader({ transport, baudrate: 115200, romBaudrate: 115200, terminal });
  loader.cpcLoaderId = "loader-" + Math.random().toString(36).slice(2, 8);  // diagnostics: one loader per run
  const guard = guardReadOnly(loader);
  try {
    log(`CPC ${RELEASE.version} (revision ${RELEASE.revision}) read-only flashMd5sum test. Nothing is written or erased.`);
    await loader.main("default_reset");
    guard.lock();
    let revision = null;
    try { revision = loader.chip.getChipRevision ? await loader.chip.getChipRevision(loader) : null; } catch (_) { /* reported as unknown */ }
    report = await runMd5Probe(loader, { log, revision, now: () => performance.now(), commandLog: guard.commands });
    report.diagnostics.pageCodeId = PAGE_CODE_ID;
    report.diagnostics.md5CommandTimeouts = guard.commands.filter((c) => c.op === 0x13).map((c) => c.timeout);
    report.release = RELEASE;
    report.userAgent = navigator.userAgent;
    report.date = new Date().toISOString();
    report.commandsSent = [...new Set(guard.sent)].map((o) => "0x" + o.toString(16).padStart(2, "0"));
    report.blocked = guard.blocked.map(String);
    if (report.blocked.length) { report.pass = false; report.problems.push("blocked: " + report.blocked.join(", ")); }
    result(report.pass ? "PASS: flashMd5sum works on this badge (stub mode, checksums match the data read over USB)."
      : "FAIL: " + report.problems.join("; "), report.pass ? "good" : "bad");
    $("download").disabled = false;
  } catch (e) {
    log("ERROR: " + ((e && e.message) || e));
    report = { pass: false, problems: [String((e && e.message) || e)], blocked: guard.blocked.map(String), release: RELEASE };
    if (!serialProblem(e)) result("Test stopped: " + report.problems[0] + " Nothing was written.", "bad");
    $("download").disabled = false;
  } finally {
    try { await transport.setSignals(false, true); await sleep(100); await transport.setSignals(false, false); } catch (_) { /* gone */ }
    try { await transport.disconnect(); } catch (_) { /* closed */ }
    $("run").disabled = false;
  }
}

function download() {
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "cpc-flashmd5sum-test.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

if (!("serial" in navigator)) {
  $("unsupported").hidden = false;
  $("run").disabled = true;
  serialProblem(Object.assign(new Error("no Web Serial"), { code: "NO_WEB_SERIAL" }));
}
log(`Code: ${JSON.stringify(codeIds)}${mixedCode ? "  MIXED VERSIONS: reload with Ctrl+Shift+R" : ""}`);
$("run").addEventListener("click", run);
$("download").addEventListener("click", download);
