import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Calendar from "../components/Calendar";
import PeriodForm from "../components/PeriodForm";
import { a11y, SUMMARY } from "./helpers";

vi.mock("../services/api", async (orig) => ({ ...(await orig<typeof import("../services/api")>()), api: { addPeriod: vi.fn(), updatePeriod: vi.fn() } }));
import { api } from "../services/api";

const periods = [{ id: "1", start_date: "2026-03-02", end_date: "2026-03-06", intensity: null, pain: null, notes: null, version: 1 }];

describe("calendar", () => {
  it("distinguishes logged days from predicted range, expected day and ovulation estimate by text, not colour alone", () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 2, 10));
    render(<Calendar periods={periods} summary={SUMMARY} onPick={() => {}} />);
    expect(screen.getByRole("button", { name: /2 Mar, period logged/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /26 Mar, estimated period start/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /24 Mar, within estimated range/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /12 Mar, .*rough ovulation estimate/ })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "calendar legend" })).toHaveTextContent("estimated range (not certain)");
    vi.useRealTimers();
  });
  it("never marks an open period beyond its start day", () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 2, 10));
    render(<Calendar periods={[{ ...periods[0], end_date: null }]} summary={null} />);
    expect(screen.getAllByRole("button", { name: /period logged/ })).toHaveLength(1);
    vi.useRealTimers();
  });
  it("month navigation works", () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 2, 10));
    render(<Calendar periods={[]} summary={null} />);
    fireEvent.click(screen.getByRole("button", { name: "next month" }));
    expect(screen.getByRole("heading")).toHaveTextContent("April");
    vi.useRealTimers();
  });
  it("has no accessibility violations", async () => {
    const { container } = render(<Calendar periods={periods} summary={SUMMARY} onPick={() => {}} />);
    expect(await a11y(container)).toEqual([]);
  });
});

describe("period form validation", () => {
  beforeEach(() => { vi.resetAllMocks(); });
  it("rejects an end date before the start date", () => {
    render(<PeriodForm onSaved={() => {}} />);
    fireEvent.change(screen.getByLabelText("first day"), { target: { value: "2026-01-10" } });
    fireEvent.change(screen.getByLabelText(/last day/), { target: { value: "2026-01-05" } });
    fireEvent.click(screen.getByRole("button", { name: "log period" }));
    expect(screen.getByRole("alert")).toHaveTextContent("end date can't be before");
    expect(api.addPeriod).not.toHaveBeenCalled();
  });
  it("rejects a future start date", () => {
    render(<PeriodForm onSaved={() => {}} />);
    fireEvent.change(screen.getByLabelText("first day"), { target: { value: "2999-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "log period" }));
    expect(screen.getByRole("alert")).toHaveTextContent("future");
  });
  it("sends the version when editing so conflicts are detected", async () => {
    vi.mocked(api.updatePeriod).mockResolvedValue({} as never);
    render(<PeriodForm initial={periods[0]} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "save changes" }));
    await vi.waitFor(() => expect(api.updatePeriod).toHaveBeenCalledWith("1", expect.objectContaining({ version: 1 })));
  });
  it("surfaces a server conflict message", async () => {
    vi.mocked(api.addPeriod).mockRejectedValue(new Error("this overlaps a period you logged"));
    render(<PeriodForm onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "log period" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("overlaps");
  });
});

import { BraidProgress } from "../components/Braid";
import { Moonie, Tower } from "../components/Illustrations";

describe("decorative art", () => {
  it("braid progress exposes counts, not just a picture", () => {
    render(<BraidProgress value={2} max={6} label="check-in answers today" />);
    expect(screen.getByRole("img", { name: "check-in answers today: 2 of 6" })).toBeInTheDocument();
  });
  it("mascot is decorative (hidden from screen readers)", () => {
    const { container } = render(<Moonie />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
  it("tower has a text alternative and no a11y violations", async () => {
    const { container } = render(<Tower />);
    expect(screen.getByRole("img", { name: /a tower with a golden braid/ })).toBeInTheDocument();
    expect(await a11y(container)).toEqual([]);
  });
});
