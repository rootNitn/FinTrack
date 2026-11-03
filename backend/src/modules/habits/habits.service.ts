import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/app-error";
import { CreateHabitInput, UpdateHabitInput } from "./habits.dto";

export const habitsService = {
  async list(userId: string, month: string) {
    const from = new Date(`${month}-01T00:00:00.000Z`);
    const to = new Date(from);
    to.setUTCMonth(to.getUTCMonth() + 1);
    const habits = await prisma.habit.findMany({
      where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: { completions: { where: { date: { gte: from, lt: to } }, orderBy: { date: "asc" } } },
    });
    return habits.map(({ completions, ...habit }) => ({
      ...habit, startDate: habit.startDate.toISOString().slice(0, 10),
      completedDates: completions.map((completion) => completion.date.toISOString().slice(0, 10)),
    }));
  },

  async create(userId: string, input: CreateHabitInput) {
    const habit = await prisma.habit.create({ data: { ...input, userId, startDate: new Date(`${input.startDate}T00:00:00.000Z`) } });
    return { ...habit, startDate: habit.startDate.toISOString().slice(0, 10), completedDates: [] };
  },

  async update(userId: string, id: string, input: UpdateHabitInput) {
    const result = await prisma.habit.updateMany({ where: { id, userId }, data: input });
    if (!result.count) throw AppError.notFound("Habit not found");
  },

  async setCompletion(userId: string, id: string, dateString: string, completed: boolean) {
    await prisma.$transaction(async (tx) => {
      const habit = await tx.habit.findFirst({ where: { id, userId } });
      if (!habit) throw AppError.notFound("Habit not found");
      const date = new Date(`${dateString}T00:00:00.000Z`);
      if (date < habit.startDate) throw AppError.badRequest("Date is before this habit's start date");
      if (completed) {
        await tx.habitCompletion.upsert({
          where: { habitId_date: { habitId: id, date } },
          create: { habitId: id, date }, update: {},
        });
      } else {
        await tx.habitCompletion.deleteMany({ where: { habitId: id, date } });
      }
    });
  },

  async remove(userId: string, id: string) {
    const result = await prisma.habit.deleteMany({ where: { id, userId } });
    if (!result.count) throw AppError.notFound("Habit not found");
  },
};