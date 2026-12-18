import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { newsController } from "./news.controller";
import { newsListQuerySchema } from "./news.dto";

export const newsRoutes = Router();

// Headlines are public information, so every signed-in user can read them regardless of plan.
newsRoutes.use(requireAuth);

newsRoutes.get("/", validate({ query: newsListQuerySchema }), newsController.list);
