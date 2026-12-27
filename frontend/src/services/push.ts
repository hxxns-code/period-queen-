/** Browser side of notifications. Server push (works when the app is closed) needs a service worker, permission and a push subscription;
 *  on-device notifications (only while the app is open) need just permission. */

export interface Support { supported: boolean; ios: boolean; standalone: boolean }

export function support(): Support {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
  return { supported: "Notification" in window && "serviceWorker" in navigator && "PushManager" in window, ios, standalone };
}

export const permission = (): NotificationPermission | "unsupported" => ("Notification" in window ? Notification.permission : "unsupported");

export async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    const reg = (await navigator.serviceWorker.getRegistration()) ?? null;
    // Some browsers (notably iOS Safari outside the installed PWA) return a registration
    // with NO pushManager. Treat that as "no push here" instead of crashing on access.
    return reg && "pushManager" in reg && reg.pushManager ? reg : null;
  } catch { return null; }
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  if (!reg) return null;
  try { return await reg.pushManager.getSubscription(); } catch { return null; }
}

function keyBytes(b64: string): Uint8Array {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Must be called from a tap (browsers and iOS require a user gesture to ask for permission). */
export async function subscribeThisDevice(publicKey: string): Promise<{ endpoint: string; keys: { p256dh: string; auth: string } }> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(perm === "denied" ? "notifications are blocked for this app. allow them in your phone's settings, then try again." : "permission wasn't granted.");
  const reg = await registration();
  if (!reg) throw new Error("this browser can't register for push here. on iphone, add period queen to your home screen and open it from there, then try again.");
  let sub: PushSubscription;
  try {
    sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource }));
  } catch { throw new Error("this browser couldn't register for push here. on iphone, open period queen from your home screen, then try again."); }
  const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error("this browser returned an incomplete push subscription.");
  return { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } };
}

/** Subscribe WITHOUT prompting: only when permission was already granted (e.g. she tapped
 *  "turn on server push" once). Used to re-register this device automatically on later visits
 *  so closed-app push pings keep arriving. Returns null when there is nothing to subscribe. */
export async function ensurePushSubscription(publicKey: string): Promise<{ endpoint: string; keys: { p256dh: string; auth: string } } | null> {
  if (permission() !== "granted") return null;
  const reg = await registration();
  if (!reg) return null;
  try {
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource }));
    const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return null;
    return { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } };
  } catch { return null; }
}

export async function unsubscribeThisDevice(): Promise<string | null> {
  const sub = await currentSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}

export async function showLocal(title: string, body: string, tag: string): Promise<boolean> {
  if (permission() !== "granted") return false;
  const reg = await registration();
  if (reg) { await reg.showNotification(title, { body, tag, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png" }); return true; }
  new Notification(title, { body, tag });
  return true;
}
