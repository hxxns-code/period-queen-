// Validates the built PWA: manifest fields, icon files and sizes, service worker precache list, CSP meta, no API caching.
import { existsSync, readFileSync, statSync } from "node:fs";
const fail = [];
const ok = (c, m) => { if (!c) fail.push(m); };
const m = JSON.parse(readFileSync("dist/manifest.webmanifest", "utf8"));
ok(m.display === "standalone", "display must be standalone");
ok(m.start_url === "/" && m.scope === "/", "start_url/scope");
ok(/^#[0-9a-f]{6}$/i.test(m.theme_color) && /^#[0-9a-f]{6}$/i.test(m.background_color), "theme/background colour");
const purposes = m.icons.map((i) => i.purpose);
ok(purposes.includes("any") && purposes.includes("maskable"), "needs 'any' and 'maskable' icons");
for (const i of m.icons) ok(existsSync("dist" + i.src) && statSync("dist" + i.src).size > 1000, `icon missing: ${i.src}`);
ok(existsSync("dist/icons/apple-touch-icon.png"), "apple-touch-icon missing");
const html = readFileSync("dist/index.html", "utf8");
ok(html.includes('rel="manifest"') && html.includes("apple-touch-icon") && html.includes("viewport-fit=cover"), "index.html PWA tags");
ok(html.includes("Content-Security-Policy") && !html.includes("unsafe-eval"), "CSP meta missing or too loose");
const sw = readFileSync("dist/sw.js", "utf8");
ok(!sw.includes("__PRECACHE__") && !sw.includes("__VERSION__"), "service worker placeholders not replaced");
const list = JSON.parse(/const PRECACHE = (\[.*?\]);/s.exec(sw)[1]);
for (const p of list) ok(p === "/" || existsSync("dist" + p), `precache entry missing on disk: ${p}`);
ok(list.some((p) => p.startsWith("/assets/") && p.endsWith(".js")), "precache has no JS");
ok(sw.includes('startsWith("/api/")'), "service worker must bypass /api");
if (fail.length) { console.error("PWA check FAILED:\n - " + fail.join("\n - ")); process.exit(1); }
console.log(`PWA check passed (${list.length} precached files, ${m.icons.length} icons)`);
