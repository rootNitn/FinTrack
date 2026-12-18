import { z } from "zod";
import { looseBoolean } from "./zod-helpers";

describe("looseBoolean", () => {
  const schema = z.object({
    flag: looseBoolean().optional(),
    withDefault: looseBoolean().default(true),
  });

  it("parses the string 'false' as false (z.coerce.boolean() made it true)", () => {
    expect(schema.parse({ flag: "false" }).flag).toBe(false);
    expect(schema.parse({ flag: "0" }).flag).toBe(false);
    expect(schema.parse({ flag: "TRUE" }).flag).toBe(true);
    expect(schema.parse({ flag: "1" }).flag).toBe(true);
  });

  it("passes real booleans through and applies optional/default for missing values", () => {
    expect(schema.parse({ flag: false, withDefault: false })).toEqual({ flag: false, withDefault: false });
    expect(schema.parse({})).toEqual({ withDefault: true });
  });

  it("rejects unrecognised values rather than guessing", () => {
    expect(schema.safeParse({ flag: "maybe" }).success).toBe(false);
    expect(schema.safeParse({ flag: {} }).success).toBe(false);
  });
});
