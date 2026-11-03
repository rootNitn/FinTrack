import { Router } from "express";
import { AuthenticatedRequest, requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../utils/async-handler";
import { sendCreated, sendSuccess } from "../../utils/api-response";
import { AppError } from "../../utils/app-error";
import { createHabitSchema, habitCompletionSchema, habitDaySchema, habitIdSchema, habitMonthSchema, updateHabitSchema } from "./habits.dto";
import { habitsService } from "./habits.service";

function userId(req: AuthenticatedRequest) {
  if (!req.user) throw AppError.unauthorized();
  return req.user.sub;
}

export const habitsRoutes = Router();
habitsRoutes.use(requireAuth);
habitsRoutes.get("/", validate({ query: habitMonthSchema }), asyncHandler(async (req: AuthenticatedRequest, res) => {
  sendSuccess(res, await habitsService.list(userId(req), req.query.month as string));
}));
habitsRoutes.post("/", validate({ body: createHabitSchema }), asyncHandler(async (req: AuthenticatedRequest, res) => {
  sendCreated(res, await habitsService.create(userId(req), req.body));
}));
habitsRoutes.patch("/:id", validate({ params: habitIdSchema, body: updateHabitSchema }), asyncHandler(async (req: AuthenticatedRequest, res) => {
  await habitsService.update(userId(req), req.params.id, req.body);
  sendSuccess(res, { message: "Habit updated" });
}));
habitsRoutes.put("/:id/days/:date", validate({ params: habitDaySchema, body: habitCompletionSchema }), asyncHandler(async (req: AuthenticatedRequest, res) => {
  await habitsService.setCompletion(userId(req), req.params.id, req.params.date, req.body.completed);
  sendSuccess(res, { completed: req.body.completed });
}));
habitsRoutes.delete("/:id", validate({ params: habitIdSchema }), asyncHandler(async (req: AuthenticatedRequest, res) => {
  await habitsService.remove(userId(req), req.params.id);
  sendSuccess(res, { message: "Habit deleted" });
}));