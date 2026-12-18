import { z } from "zod";

export const itrDeclarationsSchema = z.object({
  multipleHouseProperties: z.boolean().default(false),
  foreignAssetsOrIncome: z.boolean().default(false),
  companyDirector: z.boolean().default(false),
  unlistedEquityShares: z.boolean().default(false),
  broughtForwardLosses: z.boolean().default(false),
});

export const itrDraftSchema = z.object({
  financialYearCode: z.string().min(1),
  /** Defaults to the regime the user selected when saving, else the cheaper regime. */
  regime: z.enum(["OLD", "NEW"]).optional(),
  declarations: itrDeclarationsSchema.default({}),
});

export type ItrDraftInput = z.infer<typeof itrDraftSchema>;

export const itrPrefillQuerySchema = z.object({
  financialYearCode: z.string().min(1),
});
