import { resolveNextRecurrenceOnUpdate, RecurringRecord } from "./recurrence.util";

const existing: RecurringRecord = {
  date: new Date("2026-01-15T00:00:00.000Z"),
  isRecurring: true,
  recurrenceInterval: "MONTHLY",
  nextRecurrenceDate: new Date("2026-12-15T00:00:00.000Z"),
};

describe("resolveNextRecurrenceOnUpdate", () => {
  it("keeps the stored next run when the edit does not touch the schedule", () => {
    // The edit forms always resend the start date — it must not rewind an old template's next run.
    const next = resolveNextRecurrenceOnUpdate(existing, { date: new Date("2026-01-15T00:00:00.000Z") });
    expect(next).toEqual(existing.nextRecurrenceDate);
  });

  it("recomputes when the start date moves to another day", () => {
    const next = resolveNextRecurrenceOnUpdate(existing, { date: new Date("2026-11-20T00:00:00.000Z") });
    expect(next?.getMonth()).toBe(11); // Dec (20 Nov + 1 month)
    expect(next?.getDate()).toBe(20);
  });

  it("recomputes when the interval changes", () => {
    const next = resolveNextRecurrenceOnUpdate(existing, { recurrenceInterval: "WEEKLY" });
    expect(next).toEqual(new Date(new Date("2026-01-15T00:00:00.000Z").getTime() + 7 * 86_400_000));
  });

  it("starts a schedule when recurrence is switched on, and clears it when switched off", () => {
    const oneOff: RecurringRecord = { ...existing, isRecurring: false, recurrenceInterval: null, nextRecurrenceDate: null };
    expect(resolveNextRecurrenceOnUpdate(oneOff, { isRecurring: true, recurrenceInterval: "MONTHLY" })).not.toBeNull();
    expect(resolveNextRecurrenceOnUpdate(existing, { isRecurring: false })).toBeNull();
  });

  it("fills in a missing next run for a recurring record that never had one", () => {
    const next = resolveNextRecurrenceOnUpdate({ ...existing, nextRecurrenceDate: null }, {});
    expect(next).not.toBeNull();
  });
});
