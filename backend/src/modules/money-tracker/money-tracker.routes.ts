import { Router } from "express";
import { AuthenticatedRequest, requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../utils/async-handler";
import { sendCreated, sendSuccess } from "../../utils/api-response";
import { AppError } from "../../utils/app-error";
import { createMoneyRecordSchema, createRepaymentSchema } from "./money-tracker.dto";
import { moneyTrackerService } from "./money-tracker.service";

function userId(req: AuthenticatedRequest) {
  if (!req.user) throw AppError.unauthorized();
  return req.user.sub;
}

export const moneyTrackerRoutes = Router();
moneyTrackerRoutes.use(requireAuth);
moneyTrackerRoutes.get("/", asyncHandler(async (req: AuthenticatedRequest, res) => {
  sendSuccess(res, await moneyTrackerService.list(userId(req)));
}));
moneyTrackerRoutes.post("/", validate({ body: createMoneyRecordSchema }), asyncHandler(async (req: AuthenticatedRequest, res) => {
  sendCreated(res, await moneyTrackerService.create(userId(req), req.body));
}));
moneyTrackerRoutes.post("/:id/repayments", validate({ body: createRepaymentSchema }), asyncHandler(async (req: AuthenticatedRequest, res) => {
  sendCreated(res, await moneyTrackerService.repay(userId(req), req.params.id, req.body));
}));
moneyTrackerRoutes.delete("/:id/repayments/:paymentId", asyncHandler(async (req: AuthenticatedRequest, res) => {
  await moneyTrackerService.undoRepayment(userId(req), req.params.id, req.params.paymentId);
  sendSuccess(res, { message: "Repayment removed" });
}));
moneyTrackerRoutes.delete("/:id", asyncHandler(async (req: AuthenticatedRequest, res) => {
  await moneyTrackerService.remove(userId(req), req.params.id);
  sendSuccess(res, { message: "Money record deleted" });
}));