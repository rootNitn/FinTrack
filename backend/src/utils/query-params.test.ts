import { z } from "zod";
import { dateQueryParam, dateRangeFilter, parseRangeEnd, withoutEmptyValues } from "./query-params";

describe("parseRangeEnd / dateRangeFilter", () => {
  it("treats a date-only `to` as the end of that day", () => {
    expect(parseRangeEnd("2026-01-31")?.toISOString()).toBe("2026-01-31T23:59:59.999Z");
    // Entries made at 15:00 on the last day are inside the range.
    const filter = dateRangeFilter("2026-01-01", "2026-01-31")!;
    expect(new Date("2026-01-31T15:00:00Z") <= filter.lte!).toBe(true);
  });

  it("leaves full timestamps untouched and omits the filter when no bounds are given", () => {
    expect(parseRangeEnd("2026-01-31T10:00:00.000Z")?.toISOString()).toBe("2026-01-31T10:00:00.000Z");
    expect(dateRangeFilter(undefined, undefined)).toBeUndefined();
    expect(dateRangeFilter("2026-01-01", undefined)).toEqual({ gte: new Date("2026-01-01") });
  });
});

describe("withoutEmptyValues + dateQueryParam", () => {
  const schema = withoutEmptyValues(z.object({ from: dateQueryParam.optional(), category: z.enum(["A", "B"]).optional() }));

  it("ignores empty strings but still rejects bad values", () => {
    expect(schema.parse({ from: "", category: "" })).toEqual({});
    expect(schema.safeParse({ from: "not-a-date" }).success).toBe(false);
    expect(schema.safeParse({ category: "C" }).success).toBe(false);
    expect(schema.parse({ from: "2026-01-01", category: "A" })).toEqual({ from: "2026-01-01", category: "A" });
  });
});
