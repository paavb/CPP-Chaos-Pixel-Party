// Read-only guard for an esptool-js ESPLoader, used by the hardware test page (hwtest.html).
// Every esptool-js request to the chip goes through loader.command(op, ...). The guard lets through only the
// commands needed to connect, load esptool's flasher stub into RAM, and then read flash and ask for checksums.
// Every flash write and erase command, and every esptool method that writes or erases, throws before anything
// is sent to the badge.
//
// Two phases:
//  - "connect" (during loader.main()): sync, register reads, register writes (the chip's own setup in esptool,
//    and the SPI controller for reading the flash ID; only the JEDEC ID command 0x9F is allowed), security info,
//    RAM download (the stub goes into RAM, not flash) and the baud rate change;
//  - "read" (after lock()): only READ_FLASH (0xD2), SPI_FLASH_MD5 (0x13) and register reads (0x0A).

export const OP = Object.freeze({
  FLASH_BEGIN: 0x02, FLASH_DATA: 0x03, FLASH_END: 0x04,
  MEM_BEGIN: 0x05, MEM_END: 0x06, MEM_DATA: 0x07,
  SYNC: 0x08, WRITE_REG: 0x09, READ_REG: 0x0a,
  SPI_SET_PARAMS: 0x0b, SPI_ATTACH: 0x0d, CHANGE_BAUDRATE: 0x0f,
  FLASH_DEFL_BEGIN: 0x10, FLASH_DEFL_DATA: 0x11, FLASH_DEFL_END: 0x12,
  SPI_FLASH_MD5: 0x13, GET_SECURITY_INFO: 0x14,
  ERASE_FLASH: 0xd0, ERASE_REGION: 0xd1, READ_FLASH: 0xd2, RUN_USER_CODE: 0xd3,
});

// Never, in any phase.
export const FORBIDDEN_OPS = Object.freeze([OP.FLASH_BEGIN, OP.FLASH_DATA, OP.FLASH_END, OP.FLASH_DEFL_BEGIN,
  OP.FLASH_DEFL_DATA, OP.FLASH_DEFL_END, OP.ERASE_FLASH, OP.ERASE_REGION, OP.SPI_SET_PARAMS, OP.SPI_ATTACH,
  OP.RUN_USER_CODE]);

export const CONNECT_OPS = Object.freeze([OP.SYNC, OP.READ_REG, OP.WRITE_REG, OP.GET_SECURITY_INFO,
  OP.MEM_BEGIN, OP.MEM_DATA, OP.MEM_END, OP.CHANGE_BAUDRATE, OP.READ_FLASH, OP.SPI_FLASH_MD5]);

export const READ_OPS = Object.freeze([OP.READ_FLASH, OP.SPI_FLASH_MD5, OP.READ_REG]);

// esptool-js methods that write or erase flash (or set it up for writing). Replaced with methods that throw.
export const WRITE_METHODS = Object.freeze(["writeFlash", "eraseFlash", "eraseRegion", "flashBegin",
  "flashDeflBegin", "flashBlock", "flashDeflBlock", "flashFinish", "flashDeflFinish", "flashSpiAttach",
  "flashSetParameters", "runUserCode"]);

const SPI_RDID = 0x9f;

export class ReadOnlyViolation extends Error {
  constructor(message) { super(message); this.name = "ReadOnlyViolation"; this.code = "READ_ONLY"; }
}

const hex = (op) => "0x" + Number(op).toString(16).padStart(2, "0");

// Installs the guard on `loader` (call before loader.main()). Returns { lock(), sent, blocked }.
export function guardReadOnly(loader) {
  if (!loader || typeof loader.command !== "function") throw new ReadOnlyViolation("not an esptool loader");
  const state = { phase: "connect", sent: [], blocked: [], commands: [] };
  const original = loader.command.bind(loader);
  loader.command = function (op = null, data, chk, waitResponse, timeout) {
    if (op !== null && op !== undefined) {
      const allowed = state.phase === "read" ? READ_OPS : CONNECT_OPS;
      if (FORBIDDEN_OPS.includes(op) || !allowed.includes(op)) {
        state.blocked.push(op);
        return Promise.reject(new ReadOnlyViolation(`Blocked esptool command ${hex(op)} in the ${state.phase} phase: this test only reads.`));
      }
      state.sent.push(op);
      // Diagnostics: the timeout esptool really uses for this command (undefined = its default).
      state.commands.push({ op, timeout: timeout === undefined ? loader.DEFAULT_TIMEOUT : timeout, at: Date.now() });
    }
    return original(op, data, chk, waitResponse, timeout);
  };
  if (typeof loader.runSpiflashCommand === "function") {
    const spi = loader.runSpiflashCommand.bind(loader);
    loader.runSpiflashCommand = function (cmd, ...rest) {
      if (state.phase !== "connect" || cmd !== SPI_RDID) {
        state.blocked.push("spi:" + hex(cmd));
        return Promise.reject(new ReadOnlyViolation(`Blocked SPI flash command ${hex(cmd)}: this test only reads.`));
      }
      return spi(cmd, ...rest);
    };
  }
  for (const name of WRITE_METHODS) {
    loader[name] = function () {
      state.blocked.push(name);
      return Promise.reject(new ReadOnlyViolation(`Blocked ${name}(): this test only reads.`));
    };
  }
  return {
    lock() { state.phase = "read"; },
    get phase() { return state.phase; },
    sent: state.sent,
    blocked: state.blocked,
    commands: state.commands,
  };
}
