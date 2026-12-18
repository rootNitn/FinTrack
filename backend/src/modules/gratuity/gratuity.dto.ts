import { z } from "zod";
import { looseBoolean, MAX_MONEY, MONEY_TOO_LARGE } from "../../utils/zod-helpers";

export const calculateGratuitySchema = z.object({
  employeeType: z.enum(["GOVERNMENT", "NON_GOVERNMENT"]),
  gratuityReceived: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  lastDrawnSalary: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  yearsOfService: z.coerce.number().min(0),
  isCoveredUnderGratuityAct: looseBoolean().optional().default(true),
  financialYearCode: z.string().min(1).optional(),
});

export type CalculateGratuityInput = z.infer<typeof calculateGratuitySchema>;
