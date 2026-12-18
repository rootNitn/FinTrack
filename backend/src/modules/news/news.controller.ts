import { Request, Response } from "express";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/api-response";
import { newsService } from "./news.service";
import { NewsListQueryInput } from "./news.dto";

export const newsController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    // `validate()` has already replaced req.query with the parsed, defaulted values.
    const query = req.query as unknown as NewsListQueryInput;
    const { items, total, lastUpdatedAt } = await newsService.list(query);
    sendSuccess(res, { items, lastUpdatedAt }, 200, {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    });
  }),
};
