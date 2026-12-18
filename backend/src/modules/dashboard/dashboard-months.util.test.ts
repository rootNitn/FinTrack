import { localMonthKey, trailingMonths } from "./dashboard-months.util";

describe("trailingMonths", () => {
  it("lists the current month last and includes months that have no entries", () => {
    const months = trailingMonths(6, new Date(2026, 11, 11));
    expect(months.map((m) => m.key)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  });

  it("crosses a year boundary", () => {
    expect(trailingMonths(3, new Date(2027, 0, 15)).map((m) => m.key)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });

  it("starts on the 1st even when today is the 31st and an earlier month is shorter", () => {
    const months = trailingMonths(6, new Date(2026, 6, 31));
    expect(months[0].key).toBe("2026-02");
    expect(months[0].start.getDate()).toBe(1);
  });

  it("formats keys with a zero-padded month", () => {
    expect(localMonthKey(new Date(2026, 2, 9))).toBe("2026-03");
  });
});
