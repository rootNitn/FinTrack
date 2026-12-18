import { z } from "zod";
import { MAX_MONEY, MONEY_TOO_LARGE, QUANTITY_TOO_LARGE, maxDecimal } from "../../utils/zod-helpers";

export const capitalGainAssetTypeSchema = z.enum(["STOCK", "MUTUAL_FUND", "PROPERTY", "GOLD", "CRYPTO"]);

export const capitalGainsTransactionInputSchema = z.object({
  assetType: capitalGainAssetTypeSchema,
  purchaseDate: z.coerce.date(),
  purchasePrice: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  saleDate: z.coerce.date(),
  salePrice: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE),
  quantity: z.coerce.number().min(0).max(maxDecimal(14, 4), QUANTITY_TOO_LARGE),
  brokerage: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE).optional().default(0),
  stampDuty: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE).optional().default(0),
  transferCharges: z.coerce.number().min(0).max(MAX_MONEY, MONEY_TOO_LARGE).optional().default(0),
});

export const calculateCapitalGainsSchema = z.object({
  financialYearCode: z.string().min(1),
  transactions: z.array(capitalGainsTransactionInputSchema).min(1),
});

export const listCapitalGainsQuerySchema = z.object({
  financialYearCode: z.string().min(1).optional(),
});

export type CapitalGainsTransactionInput = z.infer<typeof capitalGainsTransactionInputSchema>;
export type CalculateCapitalGainsInput = z.infer<typeof calculateCapitalGainsSchema>;
