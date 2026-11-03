jest.mock("../../config/prisma", () => ({
  prisma: { $transaction: jest.fn(), habit: { findMany: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() } },
}));

import { prisma } from "../../config/prisma";
import { habitsService } from "./habits.service";

describe("habit completion tracking", () => {
  const transaction = {
    habit: { findFirst: jest.fn() },
    habitCompletion: { upsert: jest.fn(), deleteMany: jest.fn() },
  };

  beforeEach(() => {
    jest.resetAllMocks();
    (prisma.$transaction as jest.Mock).mockImplementation((callback) => callback(transaction));
    transaction.habit.findFirst.mockResolvedValue({ startDate: new Date("2026-11-01T00:00:00.000Z") });
  });

  it("sets completion idempotently for the owning user", async () => {
    await habitsService.setCompletion("owner", "habit", "2026-11-02", true);
    expect(transaction.habit.findFirst).toHaveBeenCalledWith({ where: { id: "habit", userId: "owner" } });
    expect(transaction.habitCompletion.upsert).toHaveBeenCalledWith({
      where: { habitId_date: { habitId: "habit", date: new Date("2026-11-02T00:00:00.000Z") } },
      create: { habitId: "habit", date: new Date("2026-11-02T00:00:00.000Z") }, update: {},
    });
  });

  it("removes a completion without creating an incomplete entry", async () => {
    await habitsService.setCompletion("owner", "habit", "2026-11-02", false);
    expect(transaction.habitCompletion.deleteMany).toHaveBeenCalledWith({ where: { habitId: "habit", date: new Date("2026-11-02T00:00:00.000Z") } });
    expect(transaction.habitCompletion.upsert).not.toHaveBeenCalled();
  });

  it("rejects completions on another user's habit", async () => {
    transaction.habit.findFirst.mockResolvedValue(null);
    await expect(habitsService.setCompletion("other", "habit", "2026-11-02", true)).rejects.toThrow("not found");
    expect(transaction.habitCompletion.upsert).not.toHaveBeenCalled();
  });

  it("rejects dates before a habit began", async () => {
    await expect(habitsService.setCompletion("owner", "habit", "2026-10-31", true)).rejects.toThrow("start date");
    expect(transaction.habitCompletion.upsert).not.toHaveBeenCalled();
  });

  it("limits completions to the selected month including leap years", async () => {
    (prisma.habit.findMany as jest.Mock).mockResolvedValue([{ id: "habit", startDate: new Date("2028-02-01"), completions: [{ date: new Date("2028-02-29") }] }]);
    const result = await habitsService.list("owner", "2028-02");
    expect(result[0].completedDates).toEqual(["2028-02-29"]);
    expect(prisma.habit.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "owner" },
      include: { completions: { where: { date: { gte: new Date("2028-02-01"), lt: new Date("2028-03-01") } }, orderBy: { date: "asc" } } },
    }));
  });

  it("scopes edits and deletions to the owner", async () => {
    (prisma.habit.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.habit.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });
    await expect(habitsService.update("other", "habit", { name: "Water", target: "2 L" })).rejects.toThrow("not found");
    await expect(habitsService.remove("other", "habit")).rejects.toThrow("not found");
    expect(prisma.habit.deleteMany).toHaveBeenCalledWith({ where: { id: "habit", userId: "other" } });
  });
});