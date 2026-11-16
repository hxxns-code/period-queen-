import { describe, expect, it } from "vitest";
import { monthGrid, periodDays } from "./dates";

describe("dates", () => {
  it("builds a Monday-first 42 cell grid", () => {
    const g = monthGrid(new Date(2026, 0, 15)); // Jan 2026 starts Thursday
    expect(g).toHaveLength(42);
    expect(g[0].date).toBe("2025-12-29");
    expect(g.filter((c) => c.inMonth)).toHaveLength(31);
  });
  it("expands period ranges inclusively", () => {
    expect([...periodDays([{ start_date: "2026-01-30", end_date: "2026-02-02" }])]).toEqual(["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-02"]);
  });
  it("does not invent days for open periods", () => {
    expect(periodDays([{ start_date: "2026-01-05", end_date: null }]).size).toBe(1);
  });
});
