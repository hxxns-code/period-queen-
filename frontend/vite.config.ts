import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",  // inline style attributes are needed by React/Framer Motion
  "img-src 'self' data:", "font-src 'self'", "connect-src 'self'", "manifest-src 'self'", "worker-src 'self'",
  "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join("; ");

/** Production only: inject the CSP meta tag and write the precache list (app shell, no personal data) into sw.js. */
function pwaShell(): Plugin {
  let outDir = "dist";
  return {
    name: "pq-pwa-shell", apply: "build",
    configResolved(c) { outDir = c.build.outDir; },
    transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }],
    closeBundle() {
      const assets = existsSync(`${outDir}/assets`) ? readdirSync(`${outDir}/assets`) : [];
      const keep = assets.filter((f) => !/\.map$/.test(f) && !/(ext|cyrillic|greek|vietnamese)/.test(f)).map((f) => `/assets/${f}`);
      const list = ["/", "/index.html", "/offline.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", ...keep];
      const swPath = `${outDir}/sw.js`;
      const version = createHash("sha1").update(list.join("|")).digest("hex").slice(0, 10);
      writeFileSync(swPath, readFileSync(swPath, "utf8").replace("__PRECACHE__", JSON.stringify(list)).replace("__VERSION__", version));
    },
  };
}

export default defineConfig({
  plugins: [react(), pwaShell()],
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8000" } },
  preview: { port: 4173, proxy: { "/api": "http://127.0.0.1:8000" } },
  test: { environment: "jsdom", setupFiles: ["./src/test/setup.ts"], globals: true, css: false },
});
