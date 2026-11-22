// WCAG contrast checks for the theme palettes, read from src/styles/phases.css so they can't drift.
// Buttons: white text over the glossy gradient (worst case = the lighter top edge). Text: accent and deep colours on the ivory page.
import { readFileSync } from "node:fs";
const css = readFileSync("src/styles/phases.css", "utf8");
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (c, o, a) => c.map((v, i) => Math.round(v * (1 - a) + o[i] * a));
const ivory = [251, 246, 240], white = [255, 255, 255], ink = [59, 36, 56];
const blocks = [...css.matchAll(/:root(?:\[data-phase="(\w+)"\]|, :root\[data-phase="(ivory)"\])\s*\{([^}]*)\}/g)];
const fails = []; let n = 0;
for (const m of blocks) {
  const name = m[1] ?? m[2], body = m[3];
  const get = (k) => ["r", "g", "b"].map((c) => Number(new RegExp(`--${k}-${c}:\\s*(\\d+)`).exec(body)[1]));
  const accent = get("accent"), deep = get("deep"), soft = get("soft");
  const top = mix(accent, white, 0.09);  // sheen at the lightest point
  const checks = [["button text on gloss top", ratio(white, top), 4.5], ["accent text on ivory", ratio(accent, ivory), 4.5], ["deep text on soft chip", ratio(deep, soft), 4.5], ["ink on soft surface", ratio(ink, soft), 4.5]];
  for (const [label, r, min] of checks) { n++; if (r < min) fails.push(`${name}: ${label} = ${r.toFixed(2)} (< ${min})`); }
}
if (!blocks.length) { console.error("no theme blocks found"); process.exit(1); }
if (fails.length) { console.error("Contrast check FAILED:\n - " + fails.join("\n - ")); process.exit(1); }
console.log(`Contrast check passed (${n} pairs across ${blocks.length} themes)`);
