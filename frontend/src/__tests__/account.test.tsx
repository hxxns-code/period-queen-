import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MySpace from "../features/profile/MySpace";
import { CONSENT, HEALTH, ME, PREFS, renderApp } from "./helpers";

vi.mock("../services/api", async (orig) => ({ ...(await orig<typeof import("../services/api")>()), api: {
  me: vi.fn(), prefs: vi.fn(), profile: vi.fn(), health: vi.fn(), consent: vi.fn(), logout: vi.fn(), exportData: vi.fn(), reauth: vi.fn(), deleteAccount: vi.fn(), saveHealth: vi.fn(), setConsent: vi.fn(), notificationStatus: vi.fn(), reminders: vi.fn(),
} }));
import { ApiError, api } from "../services/api";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.me).mockResolvedValue(ME); vi.mocked(api.prefs).mockResolvedValue(PREFS);
  vi.mocked(api.profile).mockResolvedValue({ display_name: "Synthetic", typical_cycle_length: null, typical_period_length: null });
  vi.mocked(api.notificationStatus).mockResolvedValue({ push_available: false, public_key: null, subscriptions: 0, detail: "private", setup_hint: "x" });
  vi.mocked(api.reminders).mockResolvedValue({ timezone: "Europe/Berlin", reminders: [] });
  vi.mocked(api.health).mockResolvedValue(HEALTH); vi.mocked(api.consent).mockResolvedValue(CONSENT);
  URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});
const open = async () => { renderApp(<MySpace />); await screen.findByRole("heading", { name: "profile & cycle" }); };

describe("My Space", () => {
  it("failed logout does NOT claim the session ended and stays signed in", async () => {
    vi.mocked(api.logout).mockRejectedValue(new ApiError(0, "can't reach the server"));
    await open();
    fireEvent.click(screen.getByRole("button", { name: "sign out" }));
    const alert = await screen.findByText(/was\s*not\s*ended|not\s+ended/i, { exact: false }).catch(() => null);
    expect(alert ?? (await screen.findByRole("alert"))).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent("still signed in");
    expect(screen.getByRole("heading", { name: "profile & cycle" })).toBeInTheDocument();
  });

  it("export asks for the password when the server requires re-authentication, then retries", async () => {
    vi.mocked(api.exportData).mockRejectedValueOnce(new ApiError(403, "please confirm your password", "reauth_required")).mockResolvedValue({ about: "x" });
    vi.mocked(api.reauth).mockResolvedValue({ ok: true });
    await open();
    fireEvent.click(screen.getByRole("button", { name: "export my data" }));
    const field = await screen.findByLabelText("password");
    fireEvent.change(field, { target: { value: "synthetic password" } });
    fireEvent.click(screen.getByRole("button", { name: "confirm" }));
    await waitFor(() => expect(api.reauth).toHaveBeenCalledWith("synthetic password"));
    await waitFor(() => expect(api.exportData).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/export has been downloaded/)).toBeInTheDocument();
  });

  it("wrong re-auth password shows an error and does not export", async () => {
    vi.mocked(api.exportData).mockRejectedValue(new ApiError(403, "please confirm your password", "reauth_required"));
    vi.mocked(api.reauth).mockRejectedValue(new ApiError(401, "that password isn't right"));
    await open();
    fireEvent.click(screen.getByRole("button", { name: "export my data" }));
    fireEvent.change(await screen.findByLabelText("password"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "confirm" }));
    expect(await screen.findByText("that password isn't right")).toBeInTheDocument();
    expect(api.exportData).toHaveBeenCalledTimes(1);
  });

  it("delete needs the exact word DELETE before it is enabled", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "delete my account" }));
    const go = await screen.findByRole("button", { name: "delete permanently" });
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByLabelText("type DELETE to confirm"), { target: { value: "delete" } });
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByLabelText("type DELETE to confirm"), { target: { value: "DELETE" } });
    expect(go).toBeEnabled();
  });

  it("optional health answers keep 'skip' distinct from 'none'", async () => {
    vi.mocked(api.saveHealth).mockImplementation(async (h) => h);
    await open();
    const group = screen.getByRole("radiogroup", { name: "allergies" });
    expect(group.querySelector('[aria-checked="true"]')).toHaveTextContent("skip");
    fireEvent.click(group.querySelector('[role="radio"]:nth-child(2)') as HTMLElement);
    fireEvent.click(screen.getAllByRole("button", { name: "save" })[1]);
    await waitFor(() => expect(api.saveHealth).toHaveBeenCalledWith(expect.objectContaining({ allergies_status: "none", allergies_text: null })));
  });
});
