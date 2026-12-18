import { z } from "zod";
import { maxDecimal } from "../../utils/zod-helpers";

/** Lab values are `Decimal(12, 4)` columns and may be negative (e.g. base excess). */
const MAX_LAB_VALUE = maxDecimal(12, 4);
const labValue = () => z.coerce.number().min(-MAX_LAB_VALUE, "Value is out of range").max(MAX_LAB_VALUE, "Value is out of range");

export const uploadHealthReportSchema = z.object({
  reportDate: z.coerce.date(),
  testDate: z.coerce.date().optional(),
  labName: z.string().max(150).optional(),
  password: z.string().max(200).optional(),
});

export const updateHealthReportSchema = z.object({
  reportDate: z.coerce.date().optional(),
  testDate: z.coerce.date().nullable().optional(),
  labName: z.string().max(150).optional(),
});

export const createHealthReportResultSchema = z.object({
  testName: z.string().min(1, "Test name is required").max(150),
  value: labValue(),
  unit: z.string().max(30).optional(),
  referenceLow: labValue().optional(),
  referenceHigh: labValue().optional(),
});

export const updateHealthReportResultSchema = createHealthReportResultSchema.partial();

export type UpdateHealthReportInput = z.infer<typeof updateHealthReportSchema>;
export type CreateHealthReportResultInput = z.infer<typeof createHealthReportResultSchema>;
export type UpdateHealthReportResultInput = z.infer<typeof updateHealthReportResultSchema>;
