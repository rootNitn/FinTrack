const tx = {
  creditCardStatement: { findFirst: jest.fn(), update: jest.fn() },
  creditCardPayment: { create: jest.fn() },
  creditCard: { update: jest.fn() },
};
const prismaMock = {
  creditCard: { findFirst: jest.fn() },
  $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
};

jest.mock("../../config/prisma", () => ({ prisma: prismaMock }));

import { creditCardsService } from "./credit-cards.service";

const decimal = (value: number) => value as never;

describe("creditCardsService.recordPayment", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.creditCard.findFirst.mockResolvedValue({ id: "card-1", userId: "user-1" });
    tx.creditCardPayment.create.mockImplementation(async ({ data }) => ({ id: "pay-1", ...data }));
    tx.creditCard.update.mockResolvedValue({ currentOutstanding: decimal(4000) });
    tx.creditCardStatement.findFirst.mockResolvedValue({ id: "st-1", cardId: "card-1", userId: "user-1" });
    tx.creditCardStatement.update.mockResolvedValue({
      id: "st-1",
      totalDue: decimal(5000),
      paidAmount: decimal(1000),
      dueDate: new Date(Date.now() + 5 * 86_400_000),
    });
  });

  it("records the payment, card balance and statement in one transaction using atomic increments", async () => {
    const payment = await creditCardsService.recordPayment("user-1", "card-1", {
      amount: 1000,
      statementId: "st-1",
      paidDate: new Date("2026-06-01"),
    });

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(payment.amount).toBe(1000);
    expect(tx.creditCard.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { currentOutstanding: { decrement: 1000 } } }),
    );
    expect(tx.creditCardStatement.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { paidAmount: { increment: 1000 } } }),
    );
    // Status is derived from the freshly-incremented row: 1000 of 5000 paid, not yet due -> partially paid.
    expect(tx.creditCardStatement.update).toHaveBeenLastCalledWith({ where: { id: "st-1" }, data: { status: "PARTIALLY_PAID" } });
  });

  it("never leaves a negative outstanding balance when a card is overpaid", async () => {
    tx.creditCard.update.mockResolvedValueOnce({ currentOutstanding: decimal(-250) });

    await creditCardsService.recordPayment("user-1", "card-1", { amount: 5000, paidDate: new Date("2026-06-01") });

    expect(tx.creditCard.update).toHaveBeenLastCalledWith({ where: { id: "card-1" }, data: { currentOutstanding: 0 } });
  });

  it("rejects a statement that isn't this card's before writing anything", async () => {
    tx.creditCardStatement.findFirst.mockResolvedValue(null);

    await expect(
      creditCardsService.recordPayment("user-1", "card-1", { amount: 10, statementId: "other", paidDate: new Date() }),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(tx.creditCardPayment.create).not.toHaveBeenCalled();
    expect(tx.creditCard.update).not.toHaveBeenCalled();
  });
});
