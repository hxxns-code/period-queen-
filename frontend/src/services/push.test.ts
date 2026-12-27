import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentSubscription, ensurePushSubscription, subscribeThisDevice } from "./push";

// Regression: on iOS Safari (especially a tab, not the installed PWA) the service-worker
// registration exists but has no pushManager. Accessing reg.pushManager.getSubscription()
// threw "undefined is not an object (evaluating 'e.pushManager.getSubscription')".
// These helpers must degrade gracefully instead.

const PUB = "B" + "A".repeat(86); // valid-length dummy applicationServerKey

function setRegistration(reg: unknown) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: vi.fn().mockResolvedValue(reg) },
  });
}

beforeEach(() => {
  vi.stubGlobal("Notification", {
    permission: "granted",
    requestPermission: vi.fn().mockResolvedValue("granted"),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  // @ts-expect-error test cleanup
  delete navigator.serviceWorker;
});

describe("push registration guards", () => {
  it("registration without pushManager: currentSubscription is null, not a crash", async () => {
    setRegistration({}); // no pushManager — the iOS Safari tab case
    await expect(currentSubscription()).resolves.toBeNull();
    await expect(ensurePushSubscription(PUB)).resolves.toBeNull();
  });

  it("registration without pushManager: subscribing explains the Home Screen step", async () => {
    setRegistration({});
    await expect(subscribeThisDevice(PUB)).rejects.toThrow(/home screen/i);
  });

  it("no service worker at all: currentSubscription is null", async () => {
    setRegistration(undefined);
    await expect(currentSubscription()).resolves.toBeNull();
  });

  it("a working pushManager returns the existing subscription", async () => {
    const fakeSub = { endpoint: "https://push.example/x", toJSON: () => ({ endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } }) };
    setRegistration({ pushManager: { getSubscription: vi.fn().mockResolvedValue(fakeSub) } });
    await expect(currentSubscription()).resolves.toBe(fakeSub);
    await expect(ensurePushSubscription(PUB)).resolves.toEqual({ endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } });
  });
});
