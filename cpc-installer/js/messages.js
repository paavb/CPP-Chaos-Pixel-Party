// Turns errors into messages a badge owner can act on. Pure (tested in cpc-installer/test/session.test.mjs).
// `stage` says how far the installer got: "connect", "read", "plan", "write" (flash writes started),
// "verify" (written, being checked).

const WRITE_RECOVERY = [
  "Unplug and replug the badge's side USB-C cable (or switch the badge off and on).",
  "Click 'Choose serial port' and select the badge again.",
  "Click 'Install or update CPP' again. This is safe: the app list is written last, so the badge still has its " +
    "previous state (the previous CPP/CPC, if there was one, and all other apps), and the install starts over.",
];

const CONNECT_RECOVERY = [
  "Check that the cable is in the USB-C port on the badge's side (not the bottom one) and is a data cable.",
  "Close other programs or tabs that use the serial port (serial monitors, other flashers).",
  "Unplug and replug the badge, click 'Choose serial port' and try again.",
];

const USB_LOST = /device has been lost|NetworkError|disconnected|The port is closed|Failed to execute 'read'|Failed to execute 'write'|Readable stream|BreakError|FramingError|BufferOverrunError|ParityError/i;
const NO_ANSWER = /Timeout|timed out|No serial data received|Failed to connect|Invalid head of packet|Wrong boot mode|serial port is already open|Failed to open/i;

// Codes of checks that stop the installer. Before writing they mean "nothing was written"; during or after
// writing (stage "write" or "verify") they must not say that.
const CHECK_CODE = /^(PT_|APPFS_|NO_APPFS|PLAN_|READ_|MD5_|DUPLICATE_|BADGE_CHANGED|VERIFY_)/;

import { classifySerial } from "./serial.js";

export function explain(err, stage, { userAgent = "" } = {}) {
  const raw = (err && err.message) || String(err);
  const code = err && err.code;
  const writing = stage === "write" || stage === "verify";
  // Opening the port: permission, port in use, wrong port... told apart as far as the browser allows (serial.js).
  // Before anything was read: nothing can have been written.
  if (stage === "connect" && !(code && CHECK_CODE.test(code))) {
    const s = classifySerial(err, { userAgent, stage });
    if (s) return { title: s.title, steps: ["Nothing was written to the badge.", ...s.steps], written: false, raw, serial: s.kind };
  }
  if (code && CHECK_CODE.test(code)) {
    if (writing)
      return { title: raw.replace(/ ?Nothing was written\.?/g, "") + " (during or after writing)", steps: WRITE_RECOVERY, written: true, raw };
    return {
      title: raw,
      steps: code === "NO_APPFS" ? ["See 'Before you start' on this page."] :
        /^(READ_|MD5_)/.test(code) ? ["Nothing was written to the badge.", ...CONNECT_RECOVERY] : ["Nothing was written to the badge."],
      written: false, raw,
    };
  }
  if (code === "NO_ROOM" || (err && err.name === "ImageError"))
    return { title: raw, steps: ["Nothing was written to the badge."], written: false, raw };
  if (USB_LOST.test(raw) || (writing && NO_ANSWER.test(raw)))
    return {
      title: writing ? "The USB connection was lost while writing." : "The USB connection to the badge was lost.",
      steps: writing ? WRITE_RECOVERY : CONNECT_RECOVERY, written: writing, raw,
    };
  if (NO_ANSWER.test(raw))
    return { title: "The badge did not answer on this port.", steps: CONNECT_RECOVERY, written: false, raw };
  return {
    title: writing ? "Writing stopped with an error." : "Something went wrong: " + raw,
    steps: writing ? WRITE_RECOVERY : ["Nothing was written to the badge.", ...CONNECT_RECOVERY], written: writing, raw,
  };
}
