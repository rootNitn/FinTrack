import { AnyZodObject, z, ZodEffects } from "zod";

/** A query-string date: `YYYY-MM-DD` or any ISO timestamp. Rejects garbage instead of passing `Invalid Date` to Prisma (a 500). */
export const dateQueryParam = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date");

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Range start (inclusive). */
export function parseRangeStart(value: string | undefined): Date | undefined {
  return value ? new Date(value) : undefined;
}

/**
 * Range end (inclusive). A bare `YYYY-MM-DD` means "through the end of that day" — `new Date("2026-01-31")`
 * is midnight at the *start* of the 31st, so a plain `lte` silently dropped every entry made later that day.
 */
export function parseRangeEnd(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  return DATE_ONLY.test(value) ? new Date(`${value}T23:59:59.999Z`) : new Date(value);
}

/** Prisma `date` filter for optional `from`/`to` query values, or `undefined` when neither is set. */
export function dateRangeFilter(from: string | undefined, to: string | undefined): { gte?: Date; lte?: Date } | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: parseRangeStart(from) } : {}),
    ...(to ? { lte: parseRangeEnd(to) } : {}),
  };
}

/** Treats `?key=` (empty string) as "not provided" so optional enum/uuid/date params don't fail validation. */
export function withoutEmptyValues<T extends AnyZodObject>(schema: T): ZodEffects<T> {
  return z.preprocess((input) => {
    if (!input || typeof input !== "object") return input;
    return Object.fromEntries(Object.entries(input as Record<string, unknown>).filter(([, value]) => value !== ""));
  }, schema) as unknown as ZodEffects<T>;
}
