jest.mock("../../config/prisma", () => ({
  prisma: { $transaction: jest.fn(), moneyRecord: { deleteMany: jest.fn(), findMany: jest.fn() } },
}));

import { prisma } from "../../config/prisma";
import { moneyTrackerService } from "./money-tracker.service";

describe("money tracker repayments", () => {
  const transaction = {
    moneyRecord: { findFirst: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
    moneyRepayment: { create: jest.fn(), findFirst: jest.fn(), deleteMany: jest.fn() },
  };
  const input = { amount: 25, date: new Date("2026-11-03") };

  beforeEach(() => {
    jest.resetAllMocks();
    (prisma.$transaction as jest.Mock).mockImplementation((callback) => callback(transaction));
    transaction.moneyRecord.findFirst.mockResolvedValue({ date: new Date("2026-11-01") });
    transaction.moneyRecord.updateMany.mockResolvedValue({ count: 1 });
    transaction.moneyRepayment.create.mockResolvedValue({ ...input, id: "payment" });
  });

  it("scopes the balance decrement to the owner and available balance", async () => {
    await expect(moneyTrackerService.repay("owner", "record", input)).resolves.toMatchObject({ amount: 25 });
    expect(transaction.moneyRecord.updateMany).toHaveBeenCalledWith({
      where: { id: "record", userId: "owner", remaining: { gte: 25 } },
      data: { remaining: { decrement: 25 } },
    });
  });

  it("rejects overpayment before recording a repayment", async () => {
    transaction.moneyRecord.updateMany.mockResolvedValue({ count: 0 });
    await expect(moneyTrackerService.repay("owner", "record", input)).rejects.toThrow("exceeds");
    expect(transaction.moneyRepayment.create).not.toHaveBeenCalled();
  });

  it("rejects another user's record", async () => {
    transaction.moneyRecord.findFirst.mockResolvedValue(null);
    await expect(moneyTrackerService.repay("other", "record", input)).rejects.toThrow("not found");
    expect(transaction.moneyRecord.updateMany).not.toHaveBeenCalled();
    expect(transaction.moneyRecord.findFirst).toHaveBeenCalledWith({ where: { id: "record", userId: "other" } });
  });

  it("rejects repayments before the original transaction", async () => {
    await expect(moneyTrackerService.repay("owner", "record", { ...input, date: new Date("2026-10-01") })).rejects.toThrow("before");
    expect(transaction.moneyRecord.updateMany).not.toHaveBeenCalled();
  });

  it("restores a balance only once when undo requests race", async () => {
    transaction.moneyRepayment.findFirst.mockResolvedValue({ amount: 25 });
    transaction.moneyRepayment.deleteMany.mockResolvedValue({ count: 0 });
    await expect(moneyTrackerService.undoRepayment("owner", "record", "payment")).rejects.toThrow("not found");
    expect(transaction.moneyRecord.update).not.toHaveBeenCalled();
  });

  it("restores the original repayment amount on undo", async () => {
    transaction.moneyRepayment.findFirst.mockResolvedValue({ amount: 25 });
    transaction.moneyRepayment.deleteMany.mockResolvedValue({ count: 1 });
    await moneyTrackerService.undoRepayment("owner", "record", "payment");
    expect(transaction.moneyRepayment.findFirst).toHaveBeenCalledWith({
      where: { id: "payment", recordId: "record", record: { userId: "owner" } },
    });
    expect(transaction.moneyRecord.update).toHaveBeenCalledWith({ where: { id: "record" }, data: { remaining: { increment: 25 } } });
  });
});