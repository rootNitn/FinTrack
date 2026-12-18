import { z } from "zod";

/** Largest value the `Decimal(14, 2)` money columns can hold; anything bigger is a database error (HTTP 500) instead of a clean 400. */
export const MAX_MONEY = 999_999_999_999.99;
export const MONEY_TOO_LARGE = "Amount is too large";

/** Largest value of a `Decimal(precision, scale)` column, e.g. `maxDecimal(14, 3)` for stock quantities. */
export function maxDecimal(precision: number, scale: number): number {
  return Number(`${"9".repeat(precision - scale)}.${"9".repeat(scale)}`);
}

/** `Decimal(14, 3)` quantity columns (business stock, order and invoice lines). */
export const MAX_QUANTITY = maxDecimal(14, 3);
export const QUANTITY_TOO_LARGE = "Quantity is too large";

const TRUE_VALUES = new Set(["true", "1", "yes", "on"]);
const FALSE_VALUES = new Set(["false", "0", "no", "off", ""]);

/**
 * Boolean parsed from JSON booleans *or* query-string / form values. `z.coerce.boolean()` is
 * `Boolean(value)`, so it turns the string "false" (and "0") into `true` — a request such as
 * `?activeOnly=false` silently did the opposite of what it said. Unrecognised values still fail
 * validation instead of being guessed.
 */
export function looseBoolean() {
  return z.preprocess((value) => {
    if (typeof value === "string") {
      const normalised = value.trim().toLowerCase();
      if (TRUE_VALUES.has(normalised)) return true;
      if (FALSE_VALUES.has(normalised)) return false;
    }
    if (value === 1) return true;
    if (value === 0) return false;
    return value;
  }, z.boolean());
}
