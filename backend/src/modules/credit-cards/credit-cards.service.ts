import { CreditCard, CreditCardPayment, CreditCardStatement, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/app-error";
import { encrypt } from "../../utils/crypto";
import { CC_DUE_SOON_DAYS } from "./credit-cards.constants";
import {
  accrueFromRate,
  computeNextDueDate,
  daysUntil,
  deriveStatementStatus,
  isDueSoon,
  maskCardNumber,
  round2,
  utilizationLevel,
  utilizationPercent,
} from "./credit-cards.util";
import {
  CreateCreditCardInput,
  CreatePaymentInput,
  CreateStatementInput,
  RedeemRewardInput,
  UpdateCreditCardInput,
  UpdateStatementInput,
} from "./credit-cards.dto";

function num(value: Prisma.Decimal | number): number {
  return Number(value);
}

function serializeCard(
  card: CreditCard & { familyMember?: { name: string } | null },
  pendingStatement?: CreditCardStatement | null
) {
  const { cardNumberEncrypted: _enc, cardNumberLast4, familyMember, ...rest } = card;
  const creditLimit = num(card.creditLimit);
  const currentOutstanding = num(card.currentOutstanding);
  const nextDueDate = pendingStatement ? pendingStatement.dueDate : computeNextDueDate(card.statementDay, card.paymentDueDays);
  const daysUntilDue = daysUntil(nextDueDate);
  const pct = utilizationPercent(currentOutstanding, creditLimit);

  return {
    ...rest,
    creditLimit,
    currentOutstanding,
    availableCredit: round2(Math.max(0, creditLimit - currentOutstanding)),
    rewardPointsBalance: num(card.rewardPointsBalance),
    cashbackBalance: num(card.cashbackBalance),
    annualFee: num(card.annualFee),
    interestRatePercent: num(card.interestRatePercent),
    rewardRatePercent: card.rewardRatePercent !== null ? num(card.rewardRatePercent) : null,
    cashbackRatePercent: card.cashbackRatePercent !== null ? num(card.cashbackRatePercent) : null,
    cardNumber: maskCardNumber(cardNumberLast4),
    utilizationPercent: pct,
    utilizationLevel: utilizationLevel(pct),
    nextDueDate,
    daysUntilDue,
    isDueSoon: isDueSoon(daysUntilDue),
    familyMemberName: familyMember?.name ?? null,
  };
}

function serializeStatement(statement: CreditCardStatement) {
  return {
    ...statement,
    totalDue: num(statement.totalDue),
    minimumDue: num(statement.minimumDue),
    amountDue: round2(Math.max(0, num(statement.totalDue) - num(statement.paidAmount))),
    paidAmount: num(statement.paidAmount),
    rewardPointsEarned: num(statement.rewardPointsEarned),
    cashbackEarned: num(statement.cashbackEarned),
    daysUntilDue: daysUntil(statement.dueDate),
  };
}

function serializePayment(payment: CreditCardPayment) {
  return { ...payment, amount: num(payment.amount) };
}

async function requireCard(userId: string, cardId: string) {
  const card = await prisma.creditCard.findFirst({
    where: { id: cardId, userId },
    include: { familyMember: { select: { name: true } } },
  });
  if (!card) throw AppError.notFound("Credit card not found");
  return card;
}

export const creditCardsService = {
  async list(userId: string, familyMemberId?: string) {
    const cards = await prisma.creditCard.findMany({
      where: { userId, ...(familyMemberId ? { familyMemberId } : {}) },
      orderBy: { createdAt: "desc" },
      include: {
        statements: { where: { status: { not: "PAID" } }, orderBy: { dueDate: "asc" }, take: 1 },
        familyMember: { select: { name: true } },
      },
    });
    return cards.map((card) => serializeCard(card, card.statements[0] ?? null));
  },

  async getById(userId: string, id: string) {
    const card = await requireCard(userId, id);
    const statements = await prisma.creditCardStatement.findMany({
      where: { cardId: id },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    });
    const payments = await prisma.creditCardPayment.findMany({ where: { cardId: id }, orderBy: { paidDate: "desc" } });
    const pending = statements
      .filter((s) => s.status !== "PAID")
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];

    return {
      ...serializeCard(card, pending ?? null),
      statements: statements.map(serializeStatement),
      payments: payments.map(serializePayment),
    };
  },

  async create(userId: string, input: CreateCreditCardInput) {
    const { cardNumber, ...rest } = input;
    const card = await prisma.creditCard.create({
      data: {
        ...rest,
        userId,
        cardNumberEncrypted: encrypt(cardNumber),
        cardNumberLast4: cardNumber.slice(-4),
      },
      include: { familyMember: { select: { name: true } } },
    });
    return serializeCard(card, null);
  },

  async update(userId: string, id: string, input: UpdateCreditCardInput) {
    await requireCard(userId, id);
    const { cardNumber, ...rest } = input;
    const card = await prisma.creditCard.update({
      where: { id },
      data: {
        ...rest,
        ...(cardNumber ? { cardNumberEncrypted: encrypt(cardNumber), cardNumberLast4: cardNumber.slice(-4) } : {}),
      },
      include: { familyMember: { select: { name: true } } },
    });
    return serializeCard(card, null);
  },

  async remove(userId: string, id: string) {
    await requireCard(userId, id);
    await prisma.creditCard.delete({ where: { id } });
  },

  async listStatements(userId: string, cardId: string) {
    await requireCard(userId, cardId);
    const statements = await prisma.creditCardStatement.findMany({
      where: { cardId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    });
    return statements.map(serializeStatement);
  },

  async createStatement(userId: string, cardId: string, input: CreateStatementInput) {
    const card = await requireCard(userId, cardId);

    const existing = await prisma.creditCardStatement.findUnique({
      where: { cardId_month_year: { cardId, month: input.month, year: input.year } },
    });
    if (existing) throw AppError.conflict("A statement for this month/year already exists for this card");

    const rewardPointsEarned = input.rewardPointsEarned ?? accrueFromRate(input.totalDue, card.rewardRatePercent !== null ? num(card.rewardRatePercent) : null);
    const cashbackEarned = input.cashbackEarned ?? accrueFromRate(input.totalDue, card.cashbackRatePercent !== null ? num(card.cashbackRatePercent) : null);

    const status = deriveStatementStatus(input.totalDue, 0, input.dueDate);
    // The statement and the card's reward balances must change together.
    const statement = await prisma.$transaction(async (tx) => {
      const created = await tx.creditCardStatement.create({
        data: { ...input, cardId, userId, status, rewardPointsEarned, cashbackEarned },
      });
      await tx.creditCard.update({
        where: { id: cardId },
        data: {
          rewardPointsBalance: { increment: rewardPointsEarned },
          cashbackBalance: { increment: cashbackEarned },
        },
      });
      return created;
    });

    return serializeStatement(statement);
  },

  async updateStatement(userId: string, cardId: string, statementId: string, input: UpdateStatementInput) {
    await requireCard(userId, cardId);
    const statement = await prisma.creditCardStatement.findFirst({ where: { id: statementId, cardId, userId } });
    if (!statement) throw AppError.notFound("Statement not found");

    const rewardDelta = input.rewardPointsEarned !== undefined ? input.rewardPointsEarned - num(statement.rewardPointsEarned) : 0;
    const cashbackDelta = input.cashbackEarned !== undefined ? input.cashbackEarned - num(statement.cashbackEarned) : 0;

    const totalDue = input.totalDue ?? num(statement.totalDue);
    const dueDate = input.dueDate ?? statement.dueDate;
    const paidAmount = num(statement.paidAmount);
    const status = deriveStatementStatus(totalDue, paidAmount, dueDate);

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.creditCardStatement.update({
        where: { id: statementId },
        data: { ...input, status },
      });
      if (rewardDelta !== 0 || cashbackDelta !== 0) {
        await tx.creditCard.update({
          where: { id: cardId },
          data: {
            rewardPointsBalance: { increment: rewardDelta },
            cashbackBalance: { increment: cashbackDelta },
          },
        });
      }
      return result;
    });

    return serializeStatement(updated);
  },

  async removeStatement(userId: string, cardId: string, statementId: string) {
    await requireCard(userId, cardId);
    const statement = await prisma.creditCardStatement.findFirst({ where: { id: statementId, cardId, userId } });
    if (!statement) throw AppError.notFound("Statement not found");

    await prisma.$transaction([
      prisma.creditCard.update({
        where: { id: cardId },
        data: {
          rewardPointsBalance: { decrement: num(statement.rewardPointsEarned) },
          cashbackBalance: { decrement: num(statement.cashbackEarned) },
        },
      }),
      prisma.creditCardStatement.delete({ where: { id: statementId } }),
    ]);
  },

  async listPayments(userId: string, cardId: string) {
    await requireCard(userId, cardId);
    const payments = await prisma.creditCardPayment.findMany({ where: { cardId }, orderBy: { paidDate: "desc" } });
    return payments.map(serializePayment);
  },

  /**
   * Records a payment against a card (optionally against one statement). The payment row, the
   * card's outstanding balance and the statement's paid amount are updated in one transaction using
   * atomic increments, so a failure can't leave them out of sync and concurrent payments can't
   * overwrite each other's totals.
   */
  async recordPayment(userId: string, cardId: string, input: CreatePaymentInput) {
    await requireCard(userId, cardId);
    const amount = round2(input.amount);

    const payment = await prisma.$transaction(async (tx) => {
      if (input.statementId) {
        const statement = await tx.creditCardStatement.findFirst({ where: { id: input.statementId, cardId, userId } });
        if (!statement) throw AppError.notFound("Statement not found");
      }

      const created = await tx.creditCardPayment.create({
        data: {
          cardId,
          userId,
          statementId: input.statementId,
          amount,
          paidDate: input.paidDate,
          method: input.method,
          notes: input.notes,
        },
      });

      const card = await tx.creditCard.update({
        where: { id: cardId },
        data: { currentOutstanding: { decrement: amount } },
        select: { currentOutstanding: true },
      });
      // Overpaying (e.g. a refund or advance payment) must not leave a negative outstanding balance.
      if (num(card.currentOutstanding) < 0) {
        await tx.creditCard.update({ where: { id: cardId }, data: { currentOutstanding: 0 } });
      }

      if (input.statementId) {
        const statement = await tx.creditCardStatement.update({
          where: { id: input.statementId },
          data: { paidAmount: { increment: amount } },
        });
        const status = deriveStatementStatus(num(statement.totalDue), num(statement.paidAmount), statement.dueDate);
        await tx.creditCardStatement.update({ where: { id: statement.id }, data: { status } });
      }

      return created;
    });

    return serializePayment(payment);
  },

  async redeem(userId: string, cardId: string, input: RedeemRewardInput) {
    const card = await requireCard(userId, cardId);
    const currentBalance = input.type === "POINTS" ? num(card.rewardPointsBalance) : num(card.cashbackBalance);
    if (input.amount > currentBalance) {
      throw AppError.badRequest(`Insufficient ${input.type === "POINTS" ? "reward points" : "cashback"} balance`);
    }

    const updated = await prisma.creditCard.update({
      where: { id: cardId },
      data:
        input.type === "POINTS"
          ? { rewardPointsBalance: { decrement: input.amount } }
          : { cashbackBalance: { decrement: input.amount } },
    });

    return serializeCard(updated, null);
  },

  async summary(userId: string) {
    const cards = await prisma.creditCard.findMany({ where: { userId, isActive: true } });
    const totalLimit = cards.reduce((sum, c) => sum + num(c.creditLimit), 0);
    const totalOutstanding = cards.reduce((sum, c) => sum + num(c.currentOutstanding), 0);
    const totalRewardPoints = cards.reduce((sum, c) => sum + num(c.rewardPointsBalance), 0);
    const totalCashback = cards.reduce((sum, c) => sum + num(c.cashbackBalance), 0);

    const pendingStatements = await prisma.creditCardStatement.findMany({
      where: { userId, status: { in: ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] } },
      orderBy: { dueDate: "asc" },
      include: { card: true },
    });

    const dueSoon = pendingStatements
      .map((s) => ({ statement: s, daysUntilDue: daysUntil(s.dueDate) }))
      .filter(({ daysUntilDue }) => daysUntilDue <= CC_DUE_SOON_DAYS)
      .map(({ statement: s, daysUntilDue }) => ({
        statementId: s.id,
        cardId: s.cardId,
        cardName: s.card.cardName,
        dueDate: s.dueDate,
        amountDue: round2(num(s.totalDue) - num(s.paidAmount)),
        daysUntilDue,
        status: daysUntilDue < 0 ? "OVERDUE" : s.status,
      }));

    return {
      cardCount: cards.length,
      totalLimit: round2(totalLimit),
      totalOutstanding: round2(totalOutstanding),
      overallUtilizationPercent: utilizationPercent(totalOutstanding, totalLimit),
      totalRewardPoints: round2(totalRewardPoints),
      totalCashback: round2(totalCashback),
      dueSoon,
    };
  },
};
