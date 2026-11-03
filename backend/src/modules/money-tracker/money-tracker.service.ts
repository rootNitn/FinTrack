import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/app-error";
import { CreateMoneyRecordInput, CreateRepaymentInput } from "./money-tracker.dto";

export const moneyTrackerService = {
  async list(userId: string) {
    const records = await prisma.moneyRecord.findMany({
      where: { userId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: { repayments: { orderBy: [{ date: "desc" }, { createdAt: "desc" }] } },
    });
    return records.map((record) => ({
      ...record, amount: Number(record.amount), remaining: Number(record.remaining),
      repayments: record.repayments.map((payment) => ({ ...payment, amount: Number(payment.amount) })),
    }));
  },

  async create(userId: string, input: CreateMoneyRecordInput) {
    const record = await prisma.moneyRecord.create({ data: { ...input, userId, remaining: input.amount } });
    return { ...record, amount: Number(record.amount), remaining: Number(record.remaining), repayments: [] };
  },

  async repay(userId: string, id: string, input: CreateRepaymentInput) {
    return prisma.$transaction(async (tx) => {
      const record = await tx.moneyRecord.findFirst({ where: { id, userId } });
      if (!record) throw AppError.notFound("Money record not found");
      if (input.date < record.date) throw AppError.badRequest("Repayment cannot be before the original transaction");
      const updated = await tx.moneyRecord.updateMany({
        where: { id, userId, remaining: { gte: input.amount } },
        data: { remaining: { decrement: input.amount } },
      });
      if (!updated.count) throw AppError.badRequest("Repayment exceeds the outstanding balance");
      const payment = await tx.moneyRepayment.create({ data: { ...input, recordId: id } });
      return { ...payment, amount: Number(payment.amount) };
    });
  },

  async undoRepayment(userId: string, id: string, paymentId: string) {
    await prisma.$transaction(async (tx) => {
      const payment = await tx.moneyRepayment.findFirst({ where: { id: paymentId, recordId: id, record: { userId } } });
      if (!payment) throw AppError.notFound("Repayment not found");
      const removed = await tx.moneyRepayment.deleteMany({ where: { id: paymentId, recordId: id, record: { userId } } });
      if (!removed.count) throw AppError.notFound("Repayment not found");
      await tx.moneyRecord.update({ where: { id }, data: { remaining: { increment: payment.amount } } });
    });
  },

  async remove(userId: string, id: string) {
    const removed = await prisma.moneyRecord.deleteMany({ where: { id, userId } });
    if (!removed.count) throw AppError.notFound("Money record not found");
  },
};