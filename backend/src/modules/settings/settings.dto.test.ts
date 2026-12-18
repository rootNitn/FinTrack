import { restoreBackupSchema } from "./settings.dto";

describe("restoreBackupSchema", () => {
  it("rejects an empty object or unrelated JSON so a restore can't silently wipe the account", () => {
    expect(restoreBackupSchema.safeParse({}).success).toBe(false);
    expect(restoreBackupSchema.safeParse({ hello: "world" }).success).toBe(false);
    expect(restoreBackupSchema.safeParse({ settings: { currency: "INR" } }).success).toBe(false);
  });

  it("accepts a backup that has at least one data section", () => {
    expect(restoreBackupSchema.safeParse({ expenses: [] }).success).toBe(true);
    expect(restoreBackupSchema.safeParse({ goals: [{ id: "g1" }], settings: null }).success).toBe(true);
  });

  it("still requires every record to carry an id", () => {
    expect(restoreBackupSchema.safeParse({ expenses: [{ amount: 10 }] }).success).toBe(false);
  });
});
