import { z } from "zod";
import { MAX_MONEY, MONEY_TOO_LARGE } from "../../utils/zod-helpers";

export const calculateHraSchema = z.object({
  basicSalary: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  hraReceived: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  rentPaid: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  state: z.string().min(1),
});

export type CalculateHraInput = z.infer<typeof calculateHraSchema>;
