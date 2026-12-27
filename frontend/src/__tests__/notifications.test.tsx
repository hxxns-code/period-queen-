import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsCard, RemindersCard } from "../features/profile/Notifications";
import { useLocalReminders } from "../app/useLocalReminders";
import { a11y, ME, PREFS, renderApp } from "./helpers";

vi.mock("../services/api", async (orig) => ({ ...(await orig<typeof import("../services/api")>()), api: {
  me: vi.fn(), prefs: vi.fn(), savePrefs: vi.fn(), notificationStatus: vi.fn(), subscribePush: vi.fn(), unsubscribePush: vi.fn(), testPush: vi.fn(),
  reminders: vi.fn(), addReminder: vi.fn(), editReminder: vi.fn(), deleteReminder: vi.fn(), pendingReminders: vi.fn(), ackReminder: vi.fn(),
} }));
vi.mock("../services/push", async (orig) => ({ ...(await orig<typeof import("../services/push")>()), support: vi.fn(), permission: vi.fn(), currentSubscription: vi.fn(), subscribeThisDevice: vi.fn(), unsubscribeThisDevice: vi.fn(), showLocal: vi.fn() }));
import { api } from "../services/api";
import * as push from "../services/push";

const ST = { push_available: true, public_key: "BPUBLIC", subscriptions: 0, detail: "private" as const, setup_hint: null };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.me).mockResolvedValue(ME); vi.mocked(api.prefs).mockResolvedValue(PREFS); vi.mocked(api.notificationStatus).mockResolvedValue(ST);
  vi.mocked(push.support).mockReturnValue({ supported: true, ios: false, standalone: false }); vi.mocked(push.permission).mockReturnValue("default"); vi.mocked(push.currentSubscription).mockResolvedValue(null);
});

describe("notification settings", () => {
  it("explains the difference between server push and on-device notifications", async () => {
    renderApp(<NotificationsCard />);
    expect(await screen.findByText(/reaches you even when the app is closed/)).toBeInTheDocument();
    expect(screen.getByText(/only appear while the app is open/)).toBeInTheDocument();
  });

  it("enables server push: asks permission through the tap, subscribes, registers on the server, and does NOT claim delivery yet", async () => {
    vi.mocked(push.subscribeThisDevice).mockResolvedValue({ endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } });
    vi.mocked(api.subscribePush).mockResolvedValue({ ok: true });
    renderApp(<NotificationsCard />);
    fireEvent.click(await screen.findByRole("button", { name: "turn on server push" }));
    await waitFor(() => expect(push.subscribeThisDevice).toHaveBeenCalledWith("BPUBLIC"));
    expect(api.subscribePush).toHaveBeenCalledWith({ endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } });
    expect(await screen.findByRole("status")).toHaveTextContent("use 'send a test' to confirm");
  });

  it("a test push only says 'accepted' when the server reports delivery, otherwise says nothing was delivered", async () => {
    vi.mocked(push.currentSubscription).mockResolvedValue({ endpoint: "https://push.example/x" } as PushSubscription);
    vi.mocked(api.testPush).mockResolvedValueOnce({ delivered: 0, failed: 1, removed: 0 }).mockResolvedValueOnce({ delivered: 1, failed: 0, removed: 0 });
    renderApp(<NotificationsCard />);
    fireEvent.click(await screen.findByRole("button", { name: "send a test" }));
    expect(await screen.findByRole("status")).toHaveTextContent("nothing was delivered");
    fireEvent.click(screen.getByRole("button", { name: "send a test" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("accepted 1 test notification"));
  });

  it("denied permission shows how to fix it and offers no enable button", async () => {
    vi.mocked(push.permission).mockReturnValue("denied");
    renderApp(<NotificationsCard />);
    expect(await screen.findByText(/notifications are blocked/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "turn on server push" })).not.toBeInTheDocument();
  });

  it("iPhone in Safari (not installed) is told to add the app to the Home Screen first", async () => {
    vi.mocked(push.support).mockReturnValue({ supported: true, ios: true, standalone: false });
    renderApp(<NotificationsCard />);
    expect(await screen.findByText(/add the app to your Home Screen/)).toBeInTheDocument();
  });

  it("unsupported browsers say so", async () => {
    vi.mocked(push.support).mockReturnValue({ supported: false, ios: false, standalone: false }); vi.mocked(push.permission).mockReturnValue("unsupported");
    renderApp(<NotificationsCard />);
    expect(await screen.findByText(/can't do push notifications/)).toBeInTheDocument();
  });

  it("server push not configured: says so, offers on-device only, never offers server push", async () => {
    vi.mocked(api.notificationStatus).mockResolvedValue({ ...ST, push_available: false, public_key: null, setup_hint: "server push isn't set up (VAPID keys missing)." });
    renderApp(<NotificationsCard />);
    expect(await screen.findByText(/push keys \(VAPID\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "allow on-device notifications" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "turn on server push" })).not.toBeInTheDocument();
  });

  it("detail toggle saves privately by default", async () => {
    vi.mocked(api.savePrefs).mockResolvedValue({ ...PREFS, notification_detail: "detailed" });
    renderApp(<NotificationsCard />);
    const sw = await screen.findByRole("switch", { name: /show details on the lock screen/ });
    expect(sw).toHaveAttribute("aria-checked", "false");
    fireEvent.click(sw);
    await waitFor(() => expect(api.savePrefs).toHaveBeenCalledWith({ notification_detail: "detailed" }));
  });

  it("has no accessibility violations", async () => {
    const { container } = renderApp(<NotificationsCard />);
    await screen.findByText(/reaches you even when/);
    expect(await a11y(container)).toEqual([]);
  });
});

const R = { id: "r1", kind: "custom" as const, title: "stretch", body: null, time_local: "18:30", recurrence: "weekly" as const, weekdays: [0, 3], once_date: null, offset_days: 0, enabled: true, next: "2026-11-19T18:30", last_sent_at: null };
describe("reminders", () => {
  it("lists reminders with their schedule and next time, and can pause, delete", async () => {
    vi.mocked(api.reminders).mockResolvedValue({ timezone: "Europe/Berlin", reminders: [R] });
    vi.mocked(api.editReminder).mockResolvedValue(R); vi.mocked(api.deleteReminder).mockResolvedValue(undefined);
    renderApp(<RemindersCard />);
    expect(await screen.findByText("stretch")).toBeInTheDocument();
    expect(screen.getByText(/mon, thu · 18:30/)).toBeInTheDocument();
    expect(screen.getByText(/times are in Europe\/Berlin/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: /stretch reminder enabled/ }));
    await waitFor(() => expect(api.editReminder).toHaveBeenCalledWith("r1", { enabled: false }));
    fireEvent.click(screen.getByRole("button", { name: "delete" }));
    await waitFor(() => expect(api.deleteReminder).toHaveBeenCalledWith("r1"));
  });

  it("validates before saving a custom reminder, then sends the right payload", async () => {
    vi.mocked(api.reminders).mockResolvedValue({ timezone: "Europe/Berlin", reminders: [] });
    vi.mocked(api.addReminder).mockResolvedValue(R);
    renderApp(<RemindersCard />);
    fireEvent.click(await screen.findByRole("button", { name: "add a reminder" }));
    fireEvent.click(await screen.findByRole("radio", { name: "my own reminder" }));
    fireEvent.click(screen.getByRole("button", { name: "save reminder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("give your reminder a title");
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "walk" } });
    fireEvent.click(screen.getByRole("radio", { name: "weekly" }));
    fireEvent.click(screen.getByRole("button", { name: "save reminder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("choose at least one weekday");
    fireEvent.click(screen.getByRole("button", { name: "tue" }));
    fireEvent.click(screen.getByRole("button", { name: "save reminder" }));
    await waitFor(() => expect(api.addReminder).toHaveBeenCalledWith(expect.objectContaining({ kind: "custom", title: "walk", recurrence: "weekly", weekdays: [1], time_local: "09:00" })));
  });

  it("period reminders send a day offset and no title", async () => {
    vi.mocked(api.reminders).mockResolvedValue({ timezone: "Europe/Berlin", reminders: [] });
    vi.mocked(api.addReminder).mockResolvedValue(R);
    renderApp(<RemindersCard />);
    fireEvent.click(await screen.findByRole("button", { name: "add a reminder" }));
    fireEvent.click(await screen.findByRole("radio", { name: "period coming up" }));
    fireEvent.change(screen.getByLabelText(/days before/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "save reminder" }));
    await waitFor(() => expect(api.addReminder).toHaveBeenCalledWith({ kind: "period_upcoming", time_local: "09:00", offset_days: 3 }));
  });

  it("period reminders without cycle data say they're waiting, not that they're scheduled", async () => {
    vi.mocked(api.reminders).mockResolvedValue({ timezone: "Europe/Berlin", reminders: [{ ...R, kind: "period_upcoming", title: null, recurrence: "event", weekdays: [], offset_days: 2, next: null }] });
    renderApp(<RemindersCard />);
    expect(await screen.findByText("waiting for cycle data")).toBeInTheDocument();
  });

  it("server errors are shown", async () => {
    vi.mocked(api.reminders).mockResolvedValue({ timezone: "Europe/Berlin", reminders: [] });
    vi.mocked(api.addReminder).mockRejectedValue(new Error("you can keep up to 30 reminders"));
    renderApp(<RemindersCard />);
    fireEvent.click(await screen.findByRole("button", { name: "add a reminder" }));
    fireEvent.click(await screen.findByRole("button", { name: "save reminder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("30 reminders");
  });
});

function Ticker({ active }: { active: boolean }) { useLocalReminders(active, 20); return null; }
describe("on-device reminders (app open only)", () => {
  it("shows a due reminder as a notification and acknowledges it", async () => {
    vi.mocked(push.permission).mockReturnValue("granted"); vi.mocked(push.showLocal).mockResolvedValue(true);
    vi.mocked(api.pendingReminders).mockResolvedValueOnce([{ id: "r1", key: "2026-11-18", title: "period queen", body: "a gentle reminder is waiting for you.", tag: "pq-r1" }]).mockResolvedValue([]);
    vi.mocked(api.ackReminder).mockResolvedValue({ ok: true });
    render(<Ticker active />);
    await waitFor(() => expect(push.showLocal).toHaveBeenCalledWith("period queen", "a gentle reminder is waiting for you.", "pq-r1"));
    expect(api.ackReminder).toHaveBeenCalledWith("r1", "2026-11-18");
  });
  it("stays quiet when server push is registered on this device (no duplicates)", async () => {
    vi.mocked(push.permission).mockReturnValue("granted"); vi.mocked(push.currentSubscription).mockResolvedValue({ endpoint: "x" } as PushSubscription);
    render(<Ticker active />);
    await new Promise((r) => setTimeout(r, 80));
    expect(api.pendingReminders).not.toHaveBeenCalled();
  });
  it("does nothing without permission or when inactive", async () => {
    vi.mocked(push.permission).mockReturnValue("default");
    render(<Ticker active />); render(<Ticker active={false} />);
    await new Promise((r) => setTimeout(r, 80));
    expect(api.pendingReminders).not.toHaveBeenCalled();
  });
  it("does not acknowledge when the notification could not be shown", async () => {
    vi.mocked(push.permission).mockReturnValue("granted"); vi.mocked(push.showLocal).mockResolvedValue(false);
    vi.mocked(api.pendingReminders).mockResolvedValue([{ id: "r1", key: "k", title: "t", body: "b", tag: "x" }]);
    render(<Ticker active />);
    await waitFor(() => expect(push.showLocal).toHaveBeenCalled());
    expect(api.ackReminder).not.toHaveBeenCalled();
  });
});
