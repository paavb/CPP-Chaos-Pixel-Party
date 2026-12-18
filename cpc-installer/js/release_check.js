// Checks an app binary before it can be installed: the image itself (esp_image.js: structure, checksum,
// built-in SHA-256), the published manifest (size, SHA-256, MD5, version, revision) and this installer's own
// release (version.js, generated from release.json). Pure: tested in cpc-installer/test/release.test.mjs.
import { validateImage, sha256hex, ImageError } from "./esp_image.js";
import { md5 } from "./md5.js";
import { RELEASE } from "./version.js";

const HEX64 = /^[0-9a-f]{64}$/, HEX32 = /^[0-9a-f]{32}$/;

export function checkManifestShape(m) {
  if (!m || typeof m !== "object") throw new ImageError("The release description (manifest.json) is missing.");
  const bad = [];
  if (typeof m.version !== "string" || !/^\d+\.\d+\.\d+$/.test(m.version)) bad.push("version");
  if (!Number.isInteger(m.revision) || m.revision < 1 || m.revision > 65535) bad.push("revision");
  if (typeof m.file !== "string" || !/^[A-Za-z0-9._-]+\.bin$/.test(m.file)) bad.push("file");
  if (!Number.isInteger(m.size) || m.size <= 0) bad.push("size");
  if (typeof m.sha256 !== "string" || !HEX64.test(m.sha256)) bad.push("sha256");
  if (typeof m.md5 !== "string" || !HEX32.test(m.md5)) bad.push("md5");
  if (bad.length) throw new ImageError(`The release description (manifest.json) is damaged: ${bad.join(", ")}.`);
  if (m.version !== RELEASE.version || m.revision !== RELEASE.revision)
    throw new ImageError(`The published build is ${m.version} revision ${m.revision}, but this installer is for ` +
      `${RELEASE.version} revision ${RELEASE.revision}. Reload the page; if it stays, the site is half updated.`);
  return m;
}

// A published build: everything must match the manifest. Returns { version, sha256, md5 }.
export async function checkPublished(data, manifest, subtle) {
  checkManifestShape(manifest);
  if (data.length !== manifest.size)
    throw new ImageError(`The download is ${data.length} bytes, the release says ${manifest.size}: download damaged or incomplete. Reload the page.`);
  const sha256 = await sha256hex(data, subtle);
  if (sha256 !== manifest.sha256) throw new ImageError("The download does not match the release (SHA-256 mismatch). Reload the page.");
  const m = md5(data);
  if (m !== manifest.md5) throw new ImageError("The download does not match the release (MD5 mismatch). Reload the page.");
  const info = await validateImage(data, subtle);
  if (info.version !== manifest.version)
    throw new ImageError(`The app inside says version ${info.version}, the release says ${manifest.version}.`);
  return { version: info.version, sha256, md5: m };
}

// An app the user built: the image must be intact and built from this release's version.
export async function checkOwnBuild(data, subtle) {
  const info = await validateImage(data, subtle);
  if (info.version !== RELEASE.version)
    throw new ImageError(`This app was built as version "${info.version}", this installer is for ${RELEASE.version}. ` +
      "Build it from the same source (release.json) or use the matching installer.");
  return { version: info.version, sha256: await sha256hex(data, subtle), md5: md5(data) };
}
