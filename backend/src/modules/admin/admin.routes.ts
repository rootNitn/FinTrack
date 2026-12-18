import { Router } from "express";
import { z } from "zod";
import { adminController } from "./admin.controller";
import { requireAdmin, requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { listJobStatus } from "../../jobs/job-status";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/api-response";

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireAdmin);

adminRoutes.get("/users", adminController.listUsers);
adminRoutes.patch("/users/:id/active", validate({ body: z.object({ isActive: z.boolean() }) }), adminController.setUserActive);
adminRoutes.patch("/users/:id/role", validate({ body: z.object({ role: z.enum(["USER", "ADMIN"]) }) }), adminController.setUserRole);
adminRoutes.get("/analytics", adminController.analytics);
adminRoutes.get("/audit-logs", adminController.auditLogs);
adminRoutes.get("/background-jobs", asyncHandler(async (_req, res) => {
  sendSuccess(res, await listJobStatus());
}));
