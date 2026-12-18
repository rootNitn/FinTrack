import { Router } from "express";
import { incomeController } from "./income.controller";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { createIncomeSchema, incomeListQuerySchema, updateIncomeSchema } from "./income.dto";

export const incomeRoutes = Router();

incomeRoutes.use(requireAuth);
incomeRoutes.get("/", validate({ query: incomeListQuerySchema }), incomeController.list);
incomeRoutes.get("/summary", validate({ query: incomeListQuerySchema }), incomeController.summary);
incomeRoutes.get("/export/excel", validate({ query: incomeListQuerySchema }), incomeController.exportExcel);
incomeRoutes.post("/", validate({ body: createIncomeSchema }), incomeController.create);
incomeRoutes.get("/:id", incomeController.getById);
incomeRoutes.patch("/:id", validate({ body: updateIncomeSchema }), incomeController.update);
incomeRoutes.delete("/:id", incomeController.remove);
