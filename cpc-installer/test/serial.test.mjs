// Serial port diagnostics (serial.js, messages.js): permission problems are told apart from a port in use, no
// port chosen, no Web Serial, a blocked page, a lost connection and a badge that does not answer. Commands are
// text only.
import { readFileSync } from "node:fs";
import { classifySerial, isLinux, DIALOUT_FIX, ACL_FIX } from "../js/serial.js";
import { explain } from "../js/messages.js";
import { ok, count } from "./helpers.mjs";

const LINUX = "Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0";
const DEBIAN = "Mozilla/5.0 (X11; Debian; Linux x86_64) Chrome/140.0";
const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/140.0";
const ANDROID = "Mozilla/5.0 (Linux; Android 14) Chrome/140.0";
const dom = (name, message) => Object.assign(new Error(message), { name });

ok(isLinux(LINUX) && isLinux(DEBIAN) && !isLinux(WIN) && !isLinux(MAC) && !isLinux(ANDROID), "Linux detection");
ok(DIALOUT_FIX === 'sudo usermod -aG dialout "$USER"' && ACL_FIX === 'sudo setfacl -m u:"$USER":rw /dev/ttyUSB0', "the commands from the brief");

const cases = [
  // [error, userAgent, stage, kind, permission advice expected]
  [Object.assign(new Error("x"), { code: "NO_WEB_SERIAL" }), LINUX, "connect", "unsupported", false],
  [dom("SecurityError", "Access to the feature \"serial\" is disallowed by permissions policy."), LINUX, "connect", "insecure", false],
  [dom("NotFoundError", "No port selected by the user."), LINUX, "connect", "none-chosen", false],
  [dom("InvalidStateError", "The port is already open."), LINUX, "connect", "busy-here", false],
  [dom("NetworkError", "Failed to open serial port."), LINUX, "connect", "open-failed", true],
  [dom("NetworkError", "Failed to open serial port."), DEBIAN, "connect", "open-failed", true],
  [dom("NetworkError", "Failed to open serial port."), WIN, "connect", "open-failed", false],
  [dom("NetworkError", "Failed to open serial port."), MAC, "connect", "open-failed", false],
  [new Error("open /dev/ttyUSB0: Permission denied"), LINUX, "connect", "permission", true],
  [new Error("Failed to connect with the device"), LINUX, "connect", "no-answer", false],
  [new Error("Timeout"), LINUX, "connect", "no-answer", false],
  [new Error("Failed to execute 'read' on 'ReadableStreamDefaultReader': The device has been lost."), LINUX, "connect", "lost", false],
];
for (const [err, ua, stage, kind, perm] of cases) {
  const r = classifySerial(err, { userAgent: ua, stage });
  ok(r && r.kind === kind, `${err.name}/${err.message.slice(0, 30)} (${ua.slice(13, 25)}): ${kind} (got ${r && r.kind})`);
  const text = r.title + "\n" + r.steps.join("\n");
  ok(text.includes("dialout") === perm && text.includes("setfacl") === perm,
    `${kind}: permission advice ${perm ? "shown" : "not shown"}`);
  if (perm) {
    ok(r.steps.includes("$ " + DIALOUT_FIX) && r.steps.includes("$ " + ACL_FIX), `${kind}: both commands, as commands`);
    ok(/Log out/.test(text) && /groups/.test(text) && /dialout is listed/.test(text), `${kind}: log out, log in, groups, check dialout`);
    ok(/ttyACM0/.test(text) && /again|unplugged|restarts/.test(text), `${kind}: ttyACM0 and that the ACL is temporary`);
    ok(/never runs/.test(text), `${kind}: says the page does not run them`);
  }
  if (kind === "open-failed" && isLinux(ua)) ok(/another program/.test(text) && text.indexOf("Permission") < text.indexOf("Port in use"),
    "open refused on Linux: permission first, port in use second");
  // through explain(): connect stage, nothing written
  const m = explain(err, stage, { userAgent: ua });
  ok(m.serial === kind && m.written === false && m.steps[0] === "Nothing was written to the badge.", `explain(): ${kind}, nothing written`);
}
ok(classifySerial(new Error("something unrelated"), { userAgent: LINUX }) === null, "unknown errors are not guessed");
ok(/did not answer/.test(explain(new Error("Failed to connect with the device"), "connect").title), "no answer keeps its wording");
// the connect-stage NetworkError is no longer called "connection lost" (old regex did)
ok(!/lost/.test(explain(dom("NetworkError", "Failed to open serial port."), "connect", { userAgent: LINUX }).title), "open failure is not 'lost'");
// while writing, a lost connection is still the writing-recovery case
const w = explain(new Error("The device has been lost"), "write", { userAgent: LINUX });
ok(w.written === true && !/dialout/.test(w.steps.join(" ")), "lost while writing: write recovery, no permission advice");

// The pages never run commands: no child_process / exec / fetch to a shell anywhere in the browser code.
for (const f of ["serial.js", "messages.js", "installer.js", "hwtest_page.js"]) {
  const s = readFileSync(new URL(`../js/${f}`, import.meta.url), "utf8");
  ok(!/child_process|\bexec\(|spawn\(|Deno\.|\beval\(/.test(s), `${f}: runs nothing`);
}

console.log(`serial diagnostics tests: all passed (${count()} checks)`);
