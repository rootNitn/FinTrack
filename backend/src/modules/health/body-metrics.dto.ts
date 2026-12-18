import { z } from "zod";

export const createBodyMetricSchema = z.object({
  weightKg: z.coerce.number().positive().max(1000, "Weight must be 1000 kg or less"),
  heightCm: z.coerce.number().positive().max(300, "Height must be 300 cm or less").optional(),
  bodyFatPercent: z.coerce.number().min(0).max(100).optional(),
  waistCm: z.coerce.number().positive().max(500, "Waist must be 500 cm or less").optional(),
  notes: z.string().max(500).optional(),
  recordedAt: z.coerce.date().optional(),
});

export const updateBodyMetricSchema = createBodyMetricSchema.partial();

export type CreateBodyMetricInput = z.infer<typeof createBodyMetricSchema>;
export type UpdateBodyMetricInput = z.infer<typeof updateBodyMetricSchema>;
