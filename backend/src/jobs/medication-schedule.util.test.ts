import { isDoseDue, zonedClock } from "./medication-schedule.util";

describe("zonedClock", () => {
  it("returns the date and minutes in the requested timezone, not the host's", () => {
    // 20:00 UTC on 4 Oct is 01:30 on 5 Oct in India.
    expect(zonedClock(new Date("2026-10-04T20:00:00Z"), "Asia/Kolkata")).toEqual({ date: "2026-10-05", minutes: 90 });
    expect(zonedClock(new Date("2026-10-04T20:00:00Z"), "UTC")).toEqual({ date: "2026-10-04", minutes: 1200 });
  });

  it("renders midnight as 00:xx rather than 24:xx", () => {
    expect(zonedClock(new Date("2026-10-04T18:30:00Z"), "Asia/Kolkata")).toEqual({ date: "2026-10-05", minutes: 0 });
  });
});

describe("isDoseDue", () => {
  // The scheduler ticks every 5 minutes: 08:00, 08:05, 08:10 ...
  const ticks = Array.from({ length: 24 * 12 }, (_, i) => i * 5);
  const firingTicks = (time: string) => ticks.filter((tick) => isDoseDue(time, tick));

  it("fires every scheduled time on exactly one tick, including times ending in :05", () => {
    for (const time of ["08:00", "08:05", "13:30", "21:55", "07:07"]) {
      expect(firingTicks(time)).toHaveLength(1);
    }
    expect(firingTicks("08:05")).toEqual([8 * 60 + 5]);
  });

  it("picks up an off-grid time on the first tick at or after it", () => {
    expect(firingTicks("08:07")).toEqual([8 * 60 + 10]);
  });

  it("wraps around midnight", () => {
    expect(firingTicks("23:58")).toEqual([0]);
  });

  it("ignores malformed times", () => {
    expect(isDoseDue("8am", 480)).toBe(false);
    expect(isDoseDue("25:00", 0)).toBe(false);
  });
});
