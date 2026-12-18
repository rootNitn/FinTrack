import { Router } from "express";
import { transactionsController } from "./transactions.controller";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { recentTransactionsQuerySchema, transactionListQuerySchema } from "./transactions.dto";

export const transactionRoutes = Router();

transactionRoutes.use(requireAuth);
transactionRoutes.get("/recent", validate({ query: recentTransactionsQuerySchema }), transactionsController.recent);
transactionRoutes.get("/export/excel", validate({ query: transactionListQuerySchema }), transactionsController.exportExcel);
transactionRoutes.get("/summary", validate({ query: transactionListQuerySchema }), transactionsController.summary);
transactionRoutes.get("/categories", transactionsController.categories);
transactionRoutes.get("/", validate({ query: transactionListQuerySchema }), transactionsController.list);
