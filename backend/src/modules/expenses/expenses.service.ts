import { Prisma, RecurrenceInterval } from "@prisma/client";
import { Request } from "express";
import fs from "fs";
import ExcelJS from "exceljs";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/app-error";
import { buildPaginationMeta, parsePagination } from "../../utils/pagination";
import { adjustBankAccountBalance } from "../../utils/bank-account-balance.util";
import { assertOwnedBankAccount, assertOwnedFamilyMember } from "../../utils/ownership.util";
import { addRecurrenceInterval, resolveNextRecurrenceOnUpdate } from "../../utils/recurrence.util";
import { dayRange } from "../../utils/duplicate-detection.util";
import { CreateExpenseInput, UpdateExpenseInput } from "./expenses.dto";
import { extractText } from "../documents/parsers/text-extractor.service";
import { parseReceiptText, ReceiptScanResult } from "./receipt-parser.util";
import { resolveReceiptFile } from "./receipt-path.util";
import { dateRangeFilter } from "../../utils/query-params";

function serializeExpense<T extends Record<string, unknown>>(expense: T) {
  const splits = (expense as { splits?: { amount: Prisma.Decimal }[] }).splits;
  const familyMember = (expense as { familyMember?: { name: string } | null }).familyMember;
  return {
    ...expense,
    amount: Number(expense.amount as Prisma.Decimal),
    ...(splits ? { splits: splits.map((s) => ({ ...s, amount: Number(s.amount) })) } : {}),
    familyMemberName: familyMember?.name ?? null,
    familyMember: undefined,
  };
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

async function maybeCreateLargeExpenseAlert(userId: string, amount: number, category: string) {
  const setting = await prisma.setting.findUnique({ where: { userId } });
  const threshold = setting ? Number(setting.largeExpenseThreshold) : 10000;
  const preferences = (setting?.notificationPreferences as Record<string, boolean>) ?? {};
  if (preferences.largeExpenseAlert === false) return;

  if (amount >= threshold) {
    await prisma.notification.create({
      data: {
        userId,
        type: "LARGE_EXPENSE_ALERT",
        title: "Large expense recorded",
        message: `A ${category} expense of ${amount.toFixed(2)} exceeded your alert threshold of ${threshold.toFixed(2)}.`,
      },
    });
  }
}

function buildExpenseWhere(userId: string, req: Request): Prisma.ExpenseWhereInput {
  const { search } = parsePagination(req, "date");
  const { category, from, to, familyMemberId } = req.query as Record<string, string | undefined>;

  return {
    userId,
    ...(category ? { category: category as never } : {}),
    ...(familyMemberId ? { familyMemberId } : {}),
    ...(dateRangeFilter(from, to) ? { date: dateRangeFilter(from, to) } : {}),
    ...(search ? { description: { contains: search, mode: "insensitive" } } : {}),
  };
}

export const expensesService = {
  async list(userId: string, req: Request) {
    const { skip, take, sortBy, sortDir, page, limit } = parsePagination(req, "date");
    const where = buildExpenseWhere(userId, req);

    const allowedSortFields = new Set(["date", "amount", "category", "createdAt"]);
    const orderBy = { [allowedSortFields.has(sortBy ?? "") ? sortBy! : "date"]: sortDir };

    const [items, total] = await Promise.all([
      prisma.expense.findMany({ where, skip, take, orderBy, include: { splits: true, familyMember: { select: { name: true } } } }),
      prisma.expense.count({ where }),
    ]);

    return { items: items.map(serializeExpense), meta: buildPaginationMeta(total, page, limit) };
  },

  async getById(userId: string, id: string) {
    const expense = await prisma.expense.findFirst({
      where: { id, userId },
      include: { splits: true, familyMember: { select: { name: true } } },
    });
    if (!expense) throw AppError.notFound("Expense not found");
    return serializeExpense(expense);
  },

  async create(userId: string, input: CreateExpenseInput) {
    const { splits, force, ...expenseFields } = input;

    await assertOwnedBankAccount(userId, expenseFields.bankAccountId);
    await assertOwnedFamilyMember(userId, expenseFields.familyMemberId);

    if (!force) {
      const { gte, lt } = dayRange(expenseFields.date);
      const duplicate = await prisma.expense.findFirst({
        where: { userId, date: { gte, lt }, amount: expenseFields.amount, category: expenseFields.category },
        orderBy: { createdAt: "desc" },
      });
      if (duplicate) {
        throw AppError.conflict(
          `A ${expenseFields.category} expense of ${expenseFields.amount} on ${expenseFields.date.toDateString()} already exists. Add it again anyway?`,
          { duplicate: serializeExpense(duplicate) }
        );
      }
    }

    const nextRecurrenceDate = expenseFields.isRecurring && expenseFields.recurrenceInterval
      ? addRecurrenceInterval(expenseFields.date, expenseFields.recurrenceInterval)
      : null;

    const expense = await prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: { ...expenseFields, userId, nextRecurrenceDate },
        include: { splits: true, familyMember: { select: { name: true } } },
      });

      if (splits?.length) {
        await tx.expenseSplit.createMany({
          data: splits.map((s) => ({ expenseId: created.id, participantName: s.participantName, amount: s.amount })),
        });
      }

      await tx.transaction.create({
        data: {
          userId,
          type: "EXPENSE",
          sourceType: "EXPENSE",
          sourceId: created.id,
          amount: expenseFields.amount,
          date: expenseFields.date,
          description: expenseFields.description ?? `${expenseFields.category} expense`,
          category: expenseFields.category,
          bankAccountId: expenseFields.bankAccountId,
          familyMemberId: expenseFields.familyMemberId,
        },
      });

      // An expense reduces the linked bank account's balance (no-op if not linked to one).
      await adjustBankAccountBalance(tx, expenseFields.bankAccountId, -expenseFields.amount);

      return splits?.length
        ? tx.expense.findUniqueOrThrow({ where: { id: created.id }, include: { splits: true, familyMember: { select: { name: true } } } })
        : created;
    });

    await maybeCreateLargeExpenseAlert(userId, expenseFields.amount, expenseFields.category);
    return serializeExpense(expense);
  },

  async update(userId: string, id: string, input: UpdateExpenseInput) {
    const existing = await prisma.expense.findFirst({ where: { id, userId } });
    if (!existing) throw AppError.notFound("Expense not found");

    const { splits, ...expenseFields } = input;
    await assertOwnedBankAccount(userId, expenseFields.bankAccountId);
    await assertOwnedFamilyMember(userId, expenseFields.familyMemberId);
    const nextRecurrenceDate = resolveNextRecurrenceOnUpdate(existing, expenseFields);

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.expense.update({
        where: { id },
        data: { ...expenseFields, nextRecurrenceDate },
      });

      // Reverse the old amount's effect on its (possibly different) bank account, then apply the
      // new amount to whichever account is now linked — a no-op for either side that has none.
      const newBankAccountId = expenseFields.bankAccountId !== undefined ? expenseFields.bankAccountId : existing.bankAccountId;
      const newAmount = expenseFields.amount !== undefined ? expenseFields.amount : Number(existing.amount);
      await adjustBankAccountBalance(tx, existing.bankAccountId, Number(existing.amount));
      await adjustBankAccountBalance(tx, newBankAccountId, -newAmount);

      if (splits) {
        await tx.expenseSplit.deleteMany({ where: { expenseId: id } });
        if (splits.length) {
          await tx.expenseSplit.createMany({
            data: splits.map((s) => ({ expenseId: id, participantName: s.participantName, amount: s.amount })),
          });
        }
      }

      await tx.transaction.updateMany({
        where: { userId, sourceType: "EXPENSE", sourceId: id },
        data: {
          amount: result.amount,
          date: result.date,
          description: result.description ?? `${result.category} expense`,
          category: result.category,
          bankAccountId: result.bankAccountId,
          familyMemberId: result.familyMemberId,
        },
      });

      return tx.expense.findUniqueOrThrow({ where: { id }, include: { splits: true, familyMember: { select: { name: true } } } });
    });

    return serializeExpense(updated);
  },

  async remove(userId: string, id: string) {
    const existing = await prisma.expense.findFirst({ where: { id, userId } });
    if (!existing) throw AppError.notFound("Expense not found");
    if (existing.receiptUrl) {
      const filePath = resolveReceiptFile(existing.receiptUrl);
      if (filePath) fs.promises.unlink(filePath).catch(() => undefined);
    }
    await prisma.$transaction(async (tx) => {
      // Deleting the expense reverses its effect on the linked bank account's balance.
      await adjustBankAccountBalance(tx, existing.bankAccountId, Number(existing.amount));
      await tx.transaction.deleteMany({ where: { userId, sourceType: "EXPENSE", sourceId: id } });
      await tx.expense.delete({ where: { id } });
    });
  },

  async uploadReceipt(userId: string, id: string, publicUrl: string) {
    const existing = await prisma.expense.findFirst({ where: { id, userId } });
    if (!existing) throw AppError.notFound("Expense not found");

    const uploaded = await prisma.expense.update({ where: { id }, data: { receiptUrl: publicUrl } });
    return serializeExpense(uploaded);
  },

  /**
   * OCRs a just-uploaded receipt image/PDF and returns best-effort suggested expense fields
   * (amount/date/category/description) for the user to review before saving — never auto-creates
   * an expense. Reuses the same text-extraction pipeline as the Tax document import module.
   */
  async scanReceipt(filePath: string, mimeType: string, publicUrl: string): Promise<ReceiptScanResult & { receiptUrl: string }> {
    const buffer = await fs.promises.readFile(filePath);
    let text: string;
    try {
      text = await extractText(buffer, mimeType);
    } catch {
      // OCR/extraction failure shouldn't block the user from manually filling the form — the file
      // is already saved as the receipt attachment either way.
      return { amount: null, date: null, category: null, description: null, receiptUrl: publicUrl };
    }
    return { ...parseReceiptText(text), receiptUrl: publicUrl };
  },

  async getSpendingTrends(userId: string, months = 6) {
    const start = new Date();
    start.setMonth(start.getMonth() - (months - 1));
    start.setDate(1);
    start.setHours(0, 0, 0, 0);

    const expenses = await prisma.expense.findMany({ where: { userId, date: { gte: start } } });

    const byMonth = new Map<string, number>();
    const byCategory = new Map<string, number>();
    const now = new Date();
    const currentMonthKey = monthKey(now);

    expenses.forEach((e) => {
      const key = monthKey(e.date);
      byMonth.set(key, (byMonth.get(key) ?? 0) + Number(e.amount));
      if (key === currentMonthKey) {
        byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + Number(e.amount));
      }
    });

    const monthly = Array.from(byMonth.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([label, amount]) => ({ label, amount: round2(amount) }));

    const byCategoryList = Array.from(byCategory.entries()).map(([category, amount]) => ({
      category,
      amount: round2(amount),
    }));

    return { monthly, byCategory: byCategoryList };
  },

  async setSplitSettled(userId: string, expenseId: string, splitId: string, isSettled: boolean) {
    const split = await prisma.expenseSplit.findFirst({
      where: { id: splitId, expenseId, expense: { userId } },
    });
    if (!split) throw AppError.notFound("Split not found");

    const updated = await prisma.expenseSplit.update({ where: { id: splitId }, data: { isSettled } });
    return { ...updated, amount: Number(updated.amount) };
  },

  async getSplitsSummary(userId: string) {
    const splits = await prisma.expenseSplit.findMany({
      where: { expense: { userId } },
      include: { expense: { select: { description: true, category: true, date: true } } },
      orderBy: { createdAt: "desc" },
    });

    const byParticipant = new Map<string, { participantName: string; totalOwed: number; unsettledCount: number }>();
    for (const split of splits) {
      if (split.isSettled) continue;
      const entry = byParticipant.get(split.participantName) ?? {
        participantName: split.participantName,
        totalOwed: 0,
        unsettledCount: 0,
      };
      entry.totalOwed = round2(entry.totalOwed + Number(split.amount));
      entry.unsettledCount += 1;
      byParticipant.set(split.participantName, entry);
    }

    return {
      byParticipant: Array.from(byParticipant.values()).sort((a, b) => b.totalOwed - a.totalOwed),
      unsettledSplits: splits
        .filter((s) => !s.isSettled)
        .map((s) => ({
          id: s.id,
          expenseId: s.expenseId,
          participantName: s.participantName,
          amount: Number(s.amount),
          isSettled: s.isSettled,
          expenseDescription: s.expense.description,
          expenseCategory: s.expense.category,
          expenseDate: s.expense.date,
        })),
    };
  },

  /** Exports the SAME filtered set the list endpoint would return (category/date range/search/family member) — not just an unbounded full-table dump. */
  async exportToExcel(userId: string, req: Request): Promise<Buffer> {
    const where = buildExpenseWhere(userId, req);
    const expenses = await prisma.expense.findMany({
      where,
      orderBy: { date: "desc" },
      include: { familyMember: { select: { name: true } } },
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Expenses");
    sheet.columns = [
      { header: "Date", key: "date", width: 14, style: { numFmt: "dd-mmm-yyyy" } },
      { header: "Category", key: "category", width: 16 },
      { header: "Amount", key: "amount", width: 14, style: { numFmt: "#,##0.00" } },
      { header: "Payment Mode", key: "paymentMode", width: 14 },
      { header: "Description", key: "description", width: 32 },
      { header: "Family Member", key: "familyMember", width: 18 },
      { header: "Recurring", key: "isRecurring", width: 12 },
    ];
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];

    for (const expense of expenses) {
      sheet.addRow({
        date: expense.date,
        category: expense.category,
        amount: Number(expense.amount),
        paymentMode: expense.paymentMode,
        description: expense.description ?? "",
        familyMember: expense.familyMember?.name ?? "",
        isRecurring: expense.isRecurring ? "Yes" : "No",
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  },
};

function round2(value: number) {
  return Number(value.toFixed(2));
}
