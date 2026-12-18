import { z } from "zod";
import { WorkoutType } from "@prisma/client";
import { maxDecimal } from "../../utils/zod-helpers";

export const workoutTypeEnum = z.nativeEnum(WorkoutType);

export const createWorkoutSchema = z.object({
  type: workoutTypeEnum,
  name: z.string().max(150).optional(),
  durationMinutes: z.coerce.number().int().positive().max(100_000),
  caloriesBurned: z.coerce.number().int().nonnegative().max(1_000_000).optional(),
  distanceKm: z.coerce.number().nonnegative().max(maxDecimal(6, 2), "Distance is too large").optional(),
  notes: z.string().max(500).optional(),
  date: z.coerce.date().optional(),
});

export const updateWorkoutSchema = createWorkoutSchema.partial();

export type CreateWorkoutInput = z.infer<typeof createWorkoutSchema>;
export type UpdateWorkoutInput = z.infer<typeof updateWorkoutSchema>;
