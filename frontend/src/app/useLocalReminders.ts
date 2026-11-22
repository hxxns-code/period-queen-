import { useEffect } from "react";
import { api } from "../services/api";
import { currentSubscription, permission, showLocal } from "../services/push";

/** ON-DEVICE reminders: while the app is open and notifications are allowed, show anything that is due.
 *  This does NOT work when the app is closed. Closed-app delivery is server push (see docs/notifications.md).
 *  If this device is subscribed to server push, the server delivers and this stays quiet to avoid duplicates. */
export function useLocalReminders(active: boolean, everyMs = 60_000) {
  useEffect(() => {
    if (!active) return;
    let stop = false;
    async function tick() {
      if (stop || permission() !== "granted") return;
      try {
        if (await currentSubscription()) return;
        for (const r of await api.pendingReminders()) {
          if (await showLocal(r.title, r.body, r.tag)) await api.ackReminder(r.id, r.key);
        }
      } catch { /* offline or signed out: try again next minute */ }
    }
    void tick();
    const t = setInterval(tick, everyMs);
    return () => { stop = true; clearInterval(t); };
  }, [active, everyMs]);
}
