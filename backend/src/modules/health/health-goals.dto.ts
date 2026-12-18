import { z } from "zod";
import { HealthGoalType } from "@prisma/client";
import { maxDecimal } from "../../utils/zod-helpers";

export const healthGoalTypeEnum = z.nativeEnum(HealthGoalType);

const MAX_GOAL_VALUE = maxDecimal(10, 2);

export const createHealthGoalSchema = z.object({
  type: healthGoalTypeEnum,
  targetValue: z.coerce.number().positive().max(MAX_GOAL_VALUE, "Target value is too large"),
  deadline: z.coerce.date().nullable().optional(),
});

export const updateHealthGoalSchema = z.object({
  targetValue: z.coerce.number().positive().max(MAX_GOAL_VALUE, "Target value is too large").optional(),
  deadline: z.coerce.date().nullable().optional(),
});

export type CreateHealthGoalInput = z.infer<typeof createHealthGoalSchema>;
export type UpdateHealthGoalInput = z.infer<typeof updateHealthGoalSchema>;
