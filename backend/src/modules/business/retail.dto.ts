import { z } from "zod";
import { BusinessMemberRole } from "@prisma/client";

export const memberRoleEnum = z.nativeEnum(BusinessMemberRole);

export const retailProductQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  // `z.coerce.boolean()` would turn the string "false" into true, so parse the literal instead.
  lowStockOnly: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});

export const createMemberSchema = z.object({
  businessId: z.string().uuid(),
  userId: z.string().uuid(),
  role: memberRoleEnum.default(BusinessMemberRole.CASHIER),
});

export type CreateMemberInput = z.infer<typeof createMemberSchema>;
