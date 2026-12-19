// Every import in the installer pages must match an export of the module it names. A missing export breaks
// the whole page in the browser ("The requested module './plan.js' does not provide an export named …"), so this
// is checked two ways: statically (all modules, including the browser-only page scripts) and by letting Node's
// ES module loader link every module (the same check the browser does before running any code).
import { readFileSync, readdirSync, existsSync, mkdtempSync, cpSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve, relative } from "node:path";
import { tmpdir } from "node:os";
import { ok, count } from "./helpers.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
const names = (list) => list.split(",").map((x) => x.trim()).filter(Boolean)
  .map((x) => { const m = x.match(/^(\S+)(?:\s+as\s+(\S+))?$/); return { from: m[1], as: m[2] || m[1] }; });

// Imports and exports of one module (ES module syntax as used here, including minified vendor code).
// Minified vendor code is scanned as is (comment stripping by regex is not safe on it).
export function scan(src, minified = false) {
  const s = minified ? src : strip(src);
  const imports = [], exports = new Set(), stars = [];
  for (const m of s.matchAll(/\bimport\s*(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s*as\s+[\w$]+)?\s*from\s*["']([^"']+)["']/g)) {
    if (m[1]) imports.push({ spec: m[3], name: "default" });
    if (m[2] !== undefined) for (const n of names(m[2])) imports.push({ spec: m[3], name: n.from });
    if (!m[1] && m[2] === undefined) imports.push({ spec: m[3], name: null });
  }
  for (const m of s.matchAll(/\bimport\s*["']([^"']+)["']/g)) imports.push({ spec: m[1], name: null });
  for (const m of s.matchAll(/\bexport\s*\{([^}]*)\}\s*(?:from\s*["']([^"']+)["'])?/g)) {
    for (const n of names(m[1])) {
      exports.add(n.as);
      if (m[2]) imports.push({ spec: m[2], name: n.from });
    }
  }
  for (const m of s.matchAll(/\bexport\s*\*\s*from\s*["']([^"']+)["']/g)) stars.push(m[1]);
  for (const m of s.matchAll(/\bexport\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([\w$]+)/g)) exports.add(m[1]);
  if (/\bexport\s+default\b/.test(s)) exports.add("default");
  return { imports, exports, stars };
}

function check(dir) {
  const problems = [];
  const files = [];
  const pages = readdirSync(dir).filter((f) => f.endsWith(".html"));
  for (const p of pages) {
    for (const m of readFileSync(join(dir, p), "utf8").matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)) {
      const f = join(dir, m[1]);
      if (!existsSync(f)) problems.push(`${p}: script ${m[1]} does not exist`);
      else files.push(f);
    }
  }
  for (const sub of ["js", "test"])
    for (const f of readdirSync(join(dir, sub))) if (/\.m?js$/.test(f)) files.push(join(dir, sub, f));
  const cache = new Map();
  const info = (f) => { if (!cache.has(f)) cache.set(f, scan(readFileSync(f, "utf8"), /[\\/]vendor[\\/]/.test(f))); return cache.get(f); };
  const exportsOf = (f, seen = new Set()) => {
    if (seen.has(f)) return new Set();
    seen.add(f);
    const i = info(f), all = new Set(i.exports);
    for (const st of i.stars) for (const n of exportsOf(resolve(dirname(f), st), seen)) if (n !== "default") all.add(n);
    return all;
  };
  const queue = [...new Set(files)], done = new Set();
  let links = 0;
  while (queue.length) {
    const f = queue.shift();
    if (done.has(f)) continue;
    done.add(f);
    for (const imp of info(f).imports) {
      if (!imp.spec.startsWith(".")) continue;  // node: builtins in the tests
      const target = resolve(dirname(f), imp.spec);
      if (!existsSync(target)) { problems.push(`${relative(dir, f)}: imports missing file ${imp.spec}`); continue; }
      queue.push(target);
      if (imp.name === null) continue;
      links++;
      if (!exportsOf(target).has(imp.name)) problems.push(`${relative(dir, f)}: '${imp.spec}' does not export '${imp.name}'`);
    }
  }
  return { problems, modules: done.size, links, pages: pages.length };
}

// Node links each module (resolving every named import) before evaluating it. Page scripts then fail on
// `document`, which is fine: only link errors count.
async function link(dir) {
  const problems = [];
  const mods = readdirSync(join(dir, "js")).filter((f) => f.endsWith(".js")).map((f) => join(dir, "js", f));
  for (const f of mods) {
    try { await import(pathToFileURL(f).href + "?t=" + Date.now()); } catch (e) {
      if (e instanceof SyntaxError || /does not provide an export|Cannot find module/.test(e.message))
        problems.push(`${relative(dir, f)}: ${e.message}`);
    }
  }
  return { problems, modules: mods.length };
}

// ------------------------------------------------ the real installer
{
  const r = check(root);
  for (const p of r.problems) console.error("  " + p);
  ok(r.problems.length === 0, `static: ${r.links} named imports in ${r.modules} modules of ${r.pages} pages all exist`);
  const l = await link(root);
  for (const p of l.problems) console.error("  " + p);
  ok(l.problems.length === 0, `Node links all ${l.modules} installer modules`);
  ok(scan(readFileSync(join(root, "js", "limits.js"), "utf8")).exports.has("FLASH_SIZE"), "limits.js exports FLASH_SIZE");
  ok(check(root).modules >= 15, "the page scripts and everything they import were checked");
  const lim = await import("../js/limits.js"), plan = await import("../js/plan.js");
  ok(lim.FLASH_SIZE === 16 * 1024 * 1024 && plan.FLASH_SIZE === lim.FLASH_SIZE, "FLASH_SIZE is 16 MB, same through plan.js");
}

// ------------------------------------------------ the checks find this bug (and similar ones)
{
  const tmp = mkdtempSync(join(tmpdir(), "cpc modules "));
  try {
    for (const d of ["js", "test", "vendor"]) cpSync(join(root, d), join(tmp, d), { recursive: true });
    for (const h of readdirSync(root).filter((f) => f.endsWith(".html"))) cpSync(join(root, h), join(tmp, h));
    const lim = join(tmp, "js", "limits.js");
    const orig = readFileSync(lim, "utf8");
    writeFileSync(lim, orig.replace("export const FLASH_SIZE", "const FLASH_SIZE"));
    let r = check(tmp);
    ok(r.problems.some((p) => /does not export 'FLASH_SIZE'/.test(p)), "static check catches a missing FLASH_SIZE export");
    const l = await link(tmp);
    ok(l.problems.some((p) => /FLASH_SIZE/.test(p)), "Node link check catches it too");
    writeFileSync(lim, orig);
    const page = join(tmp, "js", "hwtest_page.js");
    writeFileSync(page, readFileSync(page, "utf8").replace("import { runMd5Probe", "import { noSuchThing, runMd5Probe"));
    ok(readFileSync(page, "utf8").includes("noSuchThing"), "mutation applied");
    ok(check(tmp).problems.some((p) => /noSuchThing/.test(p)), "a wrong import in a browser-only page script is caught");
    const html = join(tmp, "index.html");
    writeFileSync(html, readFileSync(html, "utf8").replace('src="js/installer.js"', 'src="js/missing.js"'));
    ok(check(tmp).problems.some((p) => /missing\.js/.test(p)), "a page script that does not exist is caught");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

console.log(`module import/export tests: all passed (${count()} checks)`);
