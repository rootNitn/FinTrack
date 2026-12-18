import { z } from "zod";
import { MAX_MONEY, MONEY_TOO_LARGE } from "../../utils/zod-helpers";

export const calculateLeaveEncashmentSchema = z.object({
  employeeType: z.enum(["GOVERNMENT", "NON_GOVERNMENT"]),
  leaveEncashmentReceived: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  avgMonthlySalaryLast10Months: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  leaveDaysEncashed: z.coerce.number().min(0),
  yearsOfService: z.coerce.number().min(0),
  financialYearCode: z.string().min(1).optional(),
});

export type CalculateLeaveEncashmentInput = z.infer<typeof calculateLeaveEncashmentSchema>;
