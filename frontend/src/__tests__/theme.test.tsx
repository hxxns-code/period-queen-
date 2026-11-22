import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useApp } from "../app/AppContext";
import { ME, PREFS, renderApp } from "./helpers";

vi.mock("../services/api", async (orig) => ({ ...(await orig<typeof import("../services/api")>()), api: { me: vi.fn(), prefs: vi.fn(), savePrefs: vi.fn() } }));
import { api } from "../services/api";

function Probe() {
  const { prefs, effectiveTheme, setTheme, setReduceMotion, setEstimatedPhase } = useApp();
  return (<div>
    <span data-testid="mode">{prefs?.theme_mode ?? "loading"}</span><span data-testid="eff">{effectiveTheme}</span>
    <button onClick={() => setTheme("luteal").catch(() => {})}>luteal</button><button onClick={() => setReduceMotion(true)}>reduce</button>
    <button onClick={() => setEstimatedPhase("follicular")}>phase</button><button onClick={() => setEstimatedPhase("unknown")}>unknown</button>
  </div>);
}
beforeEach(() => { vi.resetAllMocks(); vi.mocked(api.me).mockResolvedValue(ME); vi.mocked(api.prefs).mockResolvedValue(PREFS); });

describe("theme", () => {
  it("unknown cycle phase uses the ivory theme, not menstrual", async () => {
    renderApp(<Probe />);
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("auto"));
    expect(screen.getByTestId("eff")).toHaveTextContent("ivory");
    expect(document.documentElement.dataset.phase).toBe("ivory");
  });

  it("auto mode follows a known estimated phase", async () => {
    renderApp(<Probe />);
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("auto"));
    fireEvent.click(screen.getByText("phase"));
    await waitFor(() => expect(document.documentElement.dataset.phase).toBe("follicular"));
    fireEvent.click(screen.getByText("unknown"));
    await waitFor(() => expect(document.documentElement.dataset.phase).toBe("ivory"));
  });

  it("a failed theme save changes nothing (no pretending it was saved)", async () => {
    vi.mocked(api.savePrefs).mockRejectedValue(new Error("can't reach the server"));
    renderApp(<Probe />);
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("auto"));
    await act(async () => { fireEvent.click(screen.getByText("luteal")); });
    expect(screen.getByTestId("mode")).toHaveTextContent("auto");
    expect(document.documentElement.dataset.phase).toBe("ivory");
  });

  it("a successful save applies the theme", async () => {
    vi.mocked(api.savePrefs).mockResolvedValue({ ...PREFS, theme_mode: "luteal" });
    renderApp(<Probe />);
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("auto"));
    fireEvent.click(screen.getByText("luteal"));
    await waitFor(() => expect(document.documentElement.dataset.phase).toBe("luteal"));
  });

  it("stored reduce-motion preference is applied app-wide", async () => {
    vi.mocked(api.prefs).mockResolvedValue({ ...PREFS, reduce_motion: true });
    renderApp(<Probe />);
    await waitFor(() => expect(document.documentElement.dataset.reduceMotion).toBe("true"));
  });
});

import { applyStoredTheme, readStoredTheme, storeTheme } from "../app/themeStore";

describe("theme persistence", () => {
  it("a manual theme is remembered across reloads (stored by name only) and applied before the server answers", () => {
    localStorage.clear();
    storeTheme("ivory");
    expect(localStorage.getItem("pq-theme")).toBe("ivory");
    applyStoredTheme();
    expect(document.documentElement.dataset.phase).toBe("ivory");
  });
  it("'auto' is never stored, so the cycle phase can't leak into browser storage", () => {
    storeTheme("luteal"); storeTheme("auto");
    expect(readStoredTheme()).toBeNull();
  });
  it("ignores junk in storage", () => {
    localStorage.setItem("pq-theme", "<script>");
    expect(readStoredTheme()).toBeNull();
  });
});
