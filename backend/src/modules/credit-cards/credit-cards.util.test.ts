import { computeNextDueDate } from "./credit-cards.util";

const ymd = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()];

describe("computeNextDueDate", () => {
  it("returns this cycle's due date while it is still in the future", () => {
    // Statement on the 5th, 20 days to pay -> due the 25th; asked on the 10th.
    expect(ymd(computeNextDueDate(5, 20, new Date(2026, 5, 10)))).toEqual([2026, 6, 25]);
  });

  it("returns today's due date on the due day itself", () => {
    expect(ymd(computeNextDueDate(5, 20, new Date(2026, 5, 25, 18, 0)))).toEqual([2026, 6, 25]);
  });

  it("moves to the next cycle once the due date has passed", () => {
    expect(ymd(computeNextDueDate(5, 20, new Date(2026, 5, 26)))).toEqual([2026, 7, 25]);
  });

  it("uses the previous month's statement when its due date spills into this month", () => {
    // Statement on the 28th, 21 days to pay: May 28 -> due Jun 18, still ahead on Jun 10.
    expect(ymd(computeNextDueDate(28, 21, new Date(2026, 5, 10)))).toEqual([2026, 6, 18]);
  });

  it("clamps a day-31 statement to short months and handles year rollover", () => {
    expect(ymd(computeNextDueDate(31, 10, new Date(2026, 1, 1)))).toEqual([2026, 2, 10]);
    expect(ymd(computeNextDueDate(15, 20, new Date(2026, 11, 20)))).toEqual([2027, 1, 4]);
  });
});
