import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home, { CelebrationCard, ComfortCard } from "../features/home/Home";
import { ME, PREFS, SUMMARY, renderApp } from "./helpers";
import type { CheckIn } from "../types";

vi.mock("../services/api", async (orig) => ({ ...(await orig<typeof import("../services/api")>()), api: {
  me: vi.fn(), prefs: vi.fn(), summary: vi.fn(), periods: vi.fn(), periodsList: vi.fn(),
  quranDaily: vi.fn(), checkin: vi.fn(), checkins: vi.fn(), nextNote: vi.fn(), savePrefs: vi.fn(),
} }));
import { api } from "../services/api";

const TODAY: CheckIn = { day: "2026-03-10", mood: null, energy: null, pain: null, skin: null, sleep_hours: null, hydration_glasses: null, symptoms: [] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.me).mockResolvedValue(ME);
  vi.mocked(api.prefs).mockResolvedValue(PREFS);
  vi.mocked(api.summary).mockResolvedValue(SUMMARY);
  vi.mocked(api.periods).mockResolvedValue([]);
  vi.mocked(api.quranDaily).mockResolvedValue({ verse: null, available: false });
  vi.mocked(api.checkin).mockResolvedValue(TODAY);
  vi.mocked(api.checkins).mockResolvedValue([]);
  vi.mocked(api.nextNote).mockResolvedValue({ note: null });
});

describe("cute home moments", () => {
  it("hugging Moonie cycles to a fresh note", async () => {
    renderApp(<Home />);
    const note = await screen.findByText(/you don't have to do everything today|a glass of water|rest is part of taking care|notice how you feel|being gentle with yourself|small routines add up|your body is allowed/);
    const before = note.textContent;
    fireEvent.click(screen.getByRole("button", { name: /give moonie a hug/i }));
    expect(screen.getByText(/you don't have to do everything today|a glass of water|rest is part of taking care|notice how you feel|being gentle with yourself|small routines add up|your body is allowed/).textContent).not.toBe(before);
  });

  it("shows milestone blooms earned by showing up", async () => {
    renderApp(<Home />);
    expect(await screen.findByText(/3 cycles tracked/)).toBeInTheDocument();
  });

  it("comfort card appears on an early period day and stays gentle", () => {
    render(<MemoryRouter><ComfortCard s={{ ...SUMMARY, status: "period_in_progress", cycle_day: 2 }} today={TODAY} /></MemoryRouter>);
    expect(screen.getByText(/be gentle with yourself today/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /comfort routines/i })).toHaveAttribute("href", "/glow");
  });

  it("comfort card hides on an ordinary day", () => {
    const { container } = render(<MemoryRouter><ComfortCard s={SUMMARY} today={TODAY} /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });

  it("celebration card reports the prediction outcome plainly", () => {
    render(<CelebrationCard
      outcome={{ expected: "2026-03-26", actual_start: "2026-03-26", difference_days: 0, timing: "on_time", cycle_length: 28, average_cycle_length: 28 }}
      onClose={() => {}} />);
    expect(screen.getByText(/right on time/i)).toBeInTheDocument();
    expect(screen.getByText(/this cycle 28 days/)).toBeInTheDocument();
  });

  it("shows the Hassan note heading and only fetches a note when she taps the button", async () => {
    vi.mocked(api.nextNote).mockResolvedValue({ note: { id: "n1", content: "hey eman, exactly as written :))" } });
    renderApp(<Home />);
    expect(await screen.findByRole("heading", { name: "Bad day?" })).toBeInTheDocument();
    expect(screen.getByText(/there's a note from Hassan for you :\)\)/i)).toBeInTheDocument();
    expect(api.nextNote).not.toHaveBeenCalled();  // never fetched until asked
    fireEvent.click(screen.getByRole("button", { name: /Read a note ❤️/ }));
    expect(await screen.findByText("hey eman, exactly as written :))")).toBeInTheDocument();
    expect(screen.getByText("Hassan ❤️")).toBeInTheDocument();
    expect(api.nextNote).toHaveBeenCalledTimes(1);
    const closes = screen.getAllByRole("button", { name: "close" });
    fireEvent.click(closes[closes.length - 1]);
    await waitFor(() => expect(api.nextNote).toHaveBeenCalledTimes(1));
  });

  it("shows the friendly fallback when Hassan hasn't added notes yet", async () => {
    vi.mocked(api.nextNote).mockResolvedValue({ note: null });
    renderApp(<Home />);
    fireEvent.click(await screen.findByRole("button", { name: /Read a note ❤️/ }));
    expect(await screen.findByText("looks like Hassan hasn't added any notes yet :))")).toBeInTheDocument();
  });
});
