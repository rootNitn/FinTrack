import { z } from "zod";

export const habitDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date");

export const habitMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
});

export const createHabitSchema = z.object({
  name: z.string().trim().min(1).max(100),
  target: z.string().trim().max(150).default(""),
  startDate: habitDateSchema,
});

export const updateHabitSchema = createHabitSchema.pick({ name: true, target: true });
export const habitIdSchema = z.object({ id: z.string().uuid() });
export const habitDaySchema = habitIdSchema.extend({ date: habitDateSchema });
export const habitCompletionSchema = z.object({ completed: z.boolean() });
export type CreateHabitInput = z.infer<typeof createHabitSchema>;
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>;