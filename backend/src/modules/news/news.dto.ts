import { z } from "zod";
import { NewsCategory } from "@prisma/client";
import { withoutEmptyValues } from "../../utils/query-params";

export const newsListQuerySchema = withoutEmptyValues(
  z.object({
    category: z.nativeEnum(NewsCategory).optional(),
    q: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).max(500).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
);

export type NewsListQueryInput = z.infer<typeof newsListQuerySchema>;
