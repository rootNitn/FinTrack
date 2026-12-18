import { Router } from "express";
import { itrFilingController } from "./itr-filing.controller";
import { requireAuth } from "../../middleware/auth";
import { requirePlan } from "../../middleware/require-plan";
import { validate } from "../../middleware/validate";
import { itrDraftSchema, itrPrefillQuerySchema } from "./itr-filing.dto";

export const itrFilingRoutes = Router();

itrFilingRoutes.use(requireAuth);
itrFilingRoutes.use(requirePlan("PRO"));

itrFilingRoutes.get("/prefill", validate({ query: itrPrefillQuerySchema }), itrFilingController.prefill);
itrFilingRoutes.post("/draft", validate({ body: itrDraftSchema }), itrFilingController.draft);
itrFilingRoutes.post("/draft/export/excel", validate({ body: itrDraftSchema }), itrFilingController.exportExcel);
itrFilingRoutes.post("/draft/export/pdf", validate({ body: itrDraftSchema }), itrFilingController.exportPdf);
