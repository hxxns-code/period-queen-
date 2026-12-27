import { describe, expect, it } from "vitest";
import { addDays, deviceTimeZone, monthGrid, periodDays, rangeDays, timezoneToSync } from "./dates";

describe("dates", () => {
  it("builds a Monday-first 42 cell grid", () => {
    const g = monthGrid(new Date(2026, 0, 15));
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
  it("addDays crosses month and DST boundaries", () => {
    expect(addDays("2026-03-28", 3)).toBe("2026-03-31");
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
  });
  it("rangeDays is inclusive", () => { expect(rangeDays("2026-01-01", "2026-01-03").size).toBe(3); });
  it("auto-syncs the stored timezone to the device region", () => {
    expect(timezoneToSync("Europe/Berlin", "Africa/Cairo")).toBe("Africa/Cairo");
    expect(timezoneToSync("Africa/Cairo", "Africa/Cairo")).toBeNull();
    expect(timezoneToSync(undefined, "Europe/Berlin")).toBe("Europe/Berlin");
    expect(timezoneToSync("Europe/Berlin", null)).toBeNull();
    expect(typeof deviceTimeZone()).toBe("string");
  });
});
