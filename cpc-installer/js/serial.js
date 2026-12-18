// What went wrong with the serial port, as precisely as the browser lets us tell. Pure (tested in
// test/serial.test.mjs). The page only shows commands; it never runs them and never changes permissions.
//
// What the browser reports (Chrome/Edge Web Serial):
//  - no navigator.serial: not Chrome/Edge, or Web Serial switched off;
//  - SecurityError: the page is not served from localhost or https, or a policy blocks serial ports;
//  - requestPort() NotFoundError: the chooser was closed without a port (none listed, or cancelled);
//  - open() InvalidStateError "already open": this browser already has the port open (another tab);
//  - open() NetworkError "Failed to open serial port.": the operating system refused. On Linux the two usual
//    causes are a missing permission (user not in the "dialout" group) and another program holding the port;
//    Chrome reports both the same way, so both are named, permission first on Linux;
//  - "Access denied" / "Permission denied" in the text: a permission problem for certain;
//  - after opening, no answer (esptool: "Failed to connect", timeouts): wrong port or not a badge in download
//    mode; never a permission problem (the port opened).

export const DIALOUT_FIX = 'sudo usermod -aG dialout "$USER"';
export const ACL_FIX = 'sudo setfacl -m u:"$USER":rw /dev/ttyUSB0';

export function isLinux(userAgent) {
  return /Linux/i.test(userAgent || "") && !/Android/i.test(userAgent || "");
}

const PERMISSION_STEPS = [
  "Permanent fix (Debian/Ubuntu): add yourself to the dialout group. Run in a terminal:",
  "$ " + DIALOUT_FIX,
  "Log out of the desktop session completely, log back in, run `groups` and check that dialout is listed.",
  "Immediate, temporary alternative (until the badge is unplugged or the computer restarts):",
  "$ " + ACL_FIX,
  "The badge's side port (CH340) is usually /dev/ttyUSB0; use /dev/ttyACM0 or another number if that is the one. " +
    "`ls -l /dev/ttyUSB* /dev/ttyACM*` lists them.",
  "This page never runs these commands: you decide whether to run them.",
];

const BUSY_STEPS = [
  "Close other programs that use the port: serial monitors (idf.py monitor, minicom, screen, Arduino), another " +
    "flasher, or another browser tab with this page.",
  "On Linux, `fuser /dev/ttyUSB0` (or ttyACM0) shows a process of yours that holds the port.",
  "Unplug and replug the badge, then choose the port again.",
];

const NOT_LISTED_STEPS = [
  "Use a USB-C data cable (some cables only charge) in the badge's side port, not the bottom one.",
  "Switch the badge on and check that the port appears: on Linux `ls /dev/ttyUSB* /dev/ttyACM*` before and after " +
    "plugging it in; `dmesg | tail` shows what the kernel saw.",
  "On some Debian/Ubuntu systems the brltty package claims CH340 serial adapters (dmesg then mentions brltty); " +
    "removing or disabling brltty frees the port.",
];

// kind: unsupported | insecure | none-chosen | busy-here | permission | open-failed | no-answer | lost | null
export function classifySerial(err, { userAgent = "", stage = "connect" } = {}) {
  if (!err) return null;
  const name = err.name || "";
  const msg = String(err.message || err);
  const linux = isLinux(userAgent);
  if (err.code === "NO_WEB_SERIAL") return {
    kind: "unsupported", title: "This browser cannot use serial ports (no Web Serial).",
    steps: ["Use Chrome or Edge on a desktop or laptop computer.", "The SD card download further down works in any browser."],
  };
  if (name === "SecurityError") return {
    kind: "insecure", title: "The browser blocked serial access for this page.",
    steps: ["Open the page as http://localhost:8000/ (python3 -m http.server 8000 -d cpc-installer), not as a file or " +
      "from another address.", "Check that no browser policy blocks serial ports."],
  };
  if (name === "NotFoundError" && /select|chosen|No port/i.test(msg)) return {
    kind: "none-chosen", title: "No serial port was chosen.",
    steps: ["If the badge was not in the list, it is not visible to the computer:", ...NOT_LISTED_STEPS],
  };
  if (name === "InvalidStateError" || /already open/i.test(msg)) return {
    kind: "busy-here", title: "The port is already open in this browser.",
    steps: ["Close the other tab or window that uses the badge (another installer or hardware test tab).", ...BUSY_STEPS.slice(2)],
  };
  if (/Access denied|Permission denied|EACCES/i.test(msg)) return {
    kind: "permission", title: "No permission to open the serial port.",
    steps: linux ? PERMISSION_STEPS : ["Your account may not use this serial port. Check the operating system's device permissions."],
    commands: linux ? [DIALOUT_FIX, ACL_FIX] : [],
  };
  if (stage === "connect" && (name === "NetworkError" || /Failed to open serial port/i.test(msg))) return linux ? {
    kind: "open-failed", title: "The serial port could not be opened: most likely no permission (Linux), or another program is using it.",
    steps: ["1. Permission (the usual cause on Debian/Ubuntu when you are not in the dialout group):", ...PERMISSION_STEPS,
      "2. Port in use:", ...BUSY_STEPS],
    commands: [DIALOUT_FIX, ACL_FIX],
  } : {
    kind: "open-failed", title: "The serial port could not be opened: another program may be using it.",
    steps: [...BUSY_STEPS, "Check that the CH340 driver is installed."],
  };
  if (/device has been lost|disconnected|The port is closed|BreakError|FramingError|ParityError|BufferOverrunError/i.test(msg)) return {
    kind: "lost", title: "The USB connection to the badge was lost.",
    steps: ["Check the cable and plug the badge in again, then choose the port again."],
  };
  if (/Failed to connect|Timeout|timed out|No serial data received|Invalid head of packet|Wrong boot mode/i.test(msg)) return {
    kind: "no-answer", title: "The port opened, but the badge did not answer on it.",
    steps: ["This is not a permission problem: the port opened.", "Choose the badge's side USB-C port (CH340); the " +
      "bottom port does not work for this.", "Unplug and replug the badge, choose the port again and retry.",
      "If it keeps failing: switch the badge off and on."],
  };
  return null;
}
