// Runs the REAL public/sw.js in a sandbox with a fake service-worker global, to test the push and click handlers' logic.
// (A real browser could not be used: headless Chromium refuses notification permission.)
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

function boot() {
  const listeners: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const focused: string[] = [];
  const self = {
    addEventListener: (t: string, f: (e: unknown) => void) => { listeners[t] = f; },
    registration: { showNotification: (title: string, options: Record<string, unknown>) => { shown.push({ title, options }); return Promise.resolve(); } },
    clients: {
      claim: () => Promise.resolve(), matchAll: vi.fn(() => Promise.resolve([] as { focus: () => void }[])),
      openWindow: (u: string) => { opened.push(u); return Promise.resolve(); },
    },
    skipWaiting: () => Promise.resolve(),
  };
  const src = readFileSync("public/sw.js", "utf8").replace("__PRECACHE__", "[]").replace("__VERSION__", "test");
  vm.runInNewContext(src, { self, caches: { open: () => Promise.resolve({ addAll: () => Promise.resolve() }), keys: () => Promise.resolve([]), match: () => Promise.resolve(undefined) }, location: { origin: "http://x" }, URL, fetch: () => Promise.reject(new Error("no")) });
  const run = async (type: string, e: Record<string, unknown>) => { let p: Promise<unknown> = Promise.resolve(); listeners[type]({ ...e, waitUntil: (x: Promise<unknown>) => { p = x; } }); await p; };
  return { run, shown, opened, focused, self };
}

describe("service worker push handling", () => {
  it("shows exactly what the server sent (generic text by default) and ignores any URL in the payload", async () => {
    const sw = boot();
    await sw.run("push", { data: { json: () => ({ title: "period queen", body: "a gentle reminder is waiting for you.", tag: "pq-1", url: "https://evil.example" }) } });
    expect(sw.shown).toHaveLength(1);
    expect(sw.shown[0].title).toBe("period queen");
    expect(sw.shown[0].options).toMatchObject({ body: "a gentle reminder is waiting for you.", tag: "pq-1", data: { url: "/" }, icon: "/icons/icon-192.png" });
  });
  it("always shows something (required for user-visible push), even for malformed or empty payloads", async () => {
    const sw = boot();
    await sw.run("push", { data: { json: () => { throw new Error("bad json"); } } });
    await sw.run("push", { data: null });
    expect(sw.shown.map((s) => s.title)).toEqual(["period queen", "period queen"]);
  });
  it("truncates oversized fields and rejects non-string ones", async () => {
    const sw = boot();
    await sw.run("push", { data: { json: () => ({ title: "x".repeat(500), body: { evil: 1 }, tag: 7 }) } });
    expect((sw.shown[0].title as string).length).toBe(80);
    expect(sw.shown[0].options).toMatchObject({ body: "", tag: "pq" });
  });
  it("tapping a notification focuses the app, or opens only the app's own root", async () => {
    const sw = boot();
    const close = vi.fn();
    await sw.run("notificationclick", { notification: { close } });
    expect(close).toHaveBeenCalled(); expect(sw.opened).toEqual(["/"]);
    const focus = vi.fn(() => Promise.resolve());
    sw.self.clients.matchAll.mockResolvedValueOnce([{ focus }] as never);
    await sw.run("notificationclick", { notification: { close } });
    expect(focus).toHaveBeenCalled();
  });
  it("still never intercepts API requests", () => {
    const src = readFileSync("public/sw.js", "utf8");
    expect(src).toMatch(/startsWith\("\/api\/"\)/);
  });
});
