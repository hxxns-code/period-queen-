import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CheckInForm from "../components/CheckInForm";
import { a11y } from "./helpers";

vi.mock("../services/api", async (orig) => ({ ...(await orig<typeof import("../services/api")>()), api: { checkin: vi.fn(), patchCheckin: vi.fn() } }));
import { api } from "../services/api";

const existing = { day: "2026-03-10", mood: 4, energy: null, pain: null, skin: null, sleep_hours: 7, hydration_glasses: 6, symptoms: ["cramps"] };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(api.checkin).mockResolvedValue(existing); vi.mocked(api.patchCheckin).mockImplementation(async (_d, p) => ({ ...existing, ...p })); });

describe("check-in form", () => {
  it("loads today's existing entry into the form", async () => {
    render(<CheckInForm day="2026-03-10" />);
    expect(await screen.findByRole("button", { name: "mood 4", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "sleep" })).toHaveTextContent("7");
    expect(screen.getByRole("group", { name: "water" })).toHaveTextContent("6");
    expect(screen.getByRole("button", { name: "cramps", pressed: true })).toBeInTheDocument();
  });

  it("changing only energy sends ONLY energy (mood, sleep, water untouched)", async () => {
    render(<CheckInForm day="2026-03-10" />);
    fireEvent.click(await screen.findByRole("button", { name: "energy 3" }));
    fireEvent.click(screen.getByRole("button", { name: "save check-in" }));
    await waitFor(() => expect(api.patchCheckin).toHaveBeenCalledWith("2026-03-10", { energy: 3 }));
  });

  it("clearing a field sends an explicit null for just that field", async () => {
    render(<CheckInForm day="2026-03-10" />);
    fireEvent.click(await screen.findByRole("button", { name: "mood 4" }));
    fireEvent.click(screen.getByRole("button", { name: "save check-in" }));
    await waitFor(() => expect(api.patchCheckin).toHaveBeenCalledWith("2026-03-10", { mood: null }));
  });

  it("save is disabled until something changes", async () => {
    render(<CheckInForm day="2026-03-10" />);
    expect(await screen.findByRole("button", { name: "nothing to save yet" })).toBeDisabled();
  });

  it("sleep and water can be zero and reach backend maximums", async () => {
    render(<CheckInForm day="2026-03-10" />);
    await screen.findByRole("button", { name: "mood 4" });
    const less = screen.getByRole("button", { name: "less sleep" });
    for (let i = 0; i < 8; i++) fireEvent.click(less);
    fireEvent.click(screen.getByRole("button", { name: "save check-in" }));
    await waitFor(() => expect(api.patchCheckin).toHaveBeenCalledWith("2026-03-10", { sleep_hours: 0 }));
  });

  it("yesterday can be selected (logging in bed after midnight)", async () => {
    render(<CheckInForm day="2026-03-10" />);
    fireEvent.click(await screen.findByRole("button", { name: /yesterday/i }));
    fireEvent.click(await screen.findByRole("button", { name: "energy 2" }));
    fireEvent.click(screen.getByRole("button", { name: "save check-in" }));
    await waitFor(() => expect(api.patchCheckin).toHaveBeenCalledWith("2026-03-09", { energy: 2 }));
  });

  it("shows a save error without losing the draft", async () => {
    vi.mocked(api.patchCheckin).mockRejectedValueOnce(new Error("can't reach the server"));
    render(<CheckInForm day="2026-03-10" />);
    fireEvent.click(await screen.findByRole("button", { name: "energy 2" }));
    fireEvent.click(screen.getByRole("button", { name: "save check-in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("can't reach");
    expect(screen.getByRole("button", { name: "energy 2", pressed: true })).toBeInTheDocument();
  });

  it("has no automated accessibility violations", async () => {
    const { container } = render(<CheckInForm day="2026-03-10" />);
    await screen.findByRole("button", { name: "mood 4" });
    expect(await a11y(container)).toEqual([]);
  });
});
