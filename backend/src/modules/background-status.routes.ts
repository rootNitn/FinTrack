import { Router } from "express";
import { listJobStatus } from "../jobs/job-status";
import { requireAuth } from "../middleware/auth";
import { sendSuccess } from "../utils/api-response";
import { AppError } from "../utils/app-error";
import { asyncHandler } from "../utils/async-handler";

export const backgroundStatusRoutes = Router();

backgroundStatusRoutes.get("/:group", requireAuth, asyncHandler(async (req, res) => {
  const { group } = req.params;
  if (group !== "quotes" && group !== "news" && group !== "reminders") {
    throw AppError.notFound("Unknown background job group");
  }
  sendSuccess(res, await listJobStatus(group));
}));
