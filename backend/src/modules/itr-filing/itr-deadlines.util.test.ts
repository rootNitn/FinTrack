import { computeFilingDeadlines, roundToTen } from "./itr-deadlines.util";

describe("roundToTen", () => {
  it("rounds to the nearest ₹10 with halves going up, for payable and refund amounts", () => {
    expect(roundToTen(1234)).toBe(1230);
    expect(roundToTen(1235)).toBe(1240);
    expect(roundToTen(-1234)).toBe(-1230);
    expect(roundToTen(-4)).toBe(0);
  });
});

describe("computeFilingDeadlines", () => {
  it("is on time up to and including 31 July of the assessment year", () => {
    const result = computeFilingDeadlines("2026-27", 1_000_000, new Date("2026-07-31T10:00:00Z"));
    expect(result?.window).toBe("ON_TIME");
    expect(result?.dueDate).toBe("31 Jul 2026");
  });

  it("allows a belated return until 31 December with a ₹5,000 fee above ₹5 lakh income", () => {
    const result = computeFilingDeadlines("2026-27", 1_000_000, new Date("2026-11-30T00:00:00Z"));
    expect(result?.window).toBe("BELATED");
    expect(result?.belatedDeadline).toBe("31 Dec 2026");
    expect(result?.message).toContain("₹5,000");
  });

  it("uses the ₹1,000 late fee for income up to ₹5 lakh", () => {
    const result = computeFilingDeadlines("2026-27", 500_000, new Date("2026-08-15T00:00:00Z"));
    expect(result?.message).toContain("₹1,000");
  });

  it("only allows an updated return after 31 December", () => {
    expect(computeFilingDeadlines("2026-27", 1_000_000, new Date("2027-01-02T00:00:00Z"))?.window).toBe("UPDATED_RETURN_ONLY");
  });

  it("returns null for an unrecognised assessment year", () => {
    expect(computeFilingDeadlines("FY26", 0, new Date())).toBeNull();
  });
});
