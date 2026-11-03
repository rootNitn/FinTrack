import { describe, expect, it } from "@jest/globals";
import { createHabitSchema, habitCompletionSchema, habitDateSchema, habitMonthSchema } from "./habits.dto";

describe("habit planner validation", () => {
  it("accepts custom daily targets and trims text", () => {
    expect(createHabitSchema.parse({ name: " Water ", target: " 2 L ", startDate: "2026-11-02" }))
      .toEqual({ name: "Water", target: "2 L", startDate: "2026-11-02" });
  });

  it.each(["2026-02-29", "2026-11-31", "2026-13-01", "not-a-date"])("rejects invalid date %s", (date) => {
    expect(habitDateSchema.safeParse(date).success).toBe(false);
  });

  it("accepts leap days and validates the selected month", () => {
    expect(habitDateSchema.safeParse("2028-02-29").success).toBe(true);
    expect(habitMonthSchema.safeParse({ month: "2026-11" }).success).toBe(true);
    expect(habitMonthSchema.safeParse({ month: "2026-13" }).success).toBe(false);
  });

  it("requires a name and explicit boolean completion", () => {
    expect(createHabitSchema.safeParse({ name: " ", startDate: "2026-11-02" }).success).toBe(false);
    expect(habitCompletionSchema.safeParse({ completed: "false" }).success).toBe(false);
    expect(habitCompletionSchema.parse({ completed: false }).completed).toBe(false);
  });
});