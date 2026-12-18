import express from "express";
import request from "supertest";

const findMany = jest.fn();
const count = jest.fn();

jest.mock("../../config/prisma", () => ({ prisma: { expense: { findMany: (...args: unknown[]) => findMany(...args), count: (...args: unknown[]) => count(...args) } } }));
jest.mock("../../middleware/auth", () => ({
  requireAuth: (req: { user?: unknown }, _res: unknown, next: () => void) => {
    req.user = { sub: "user-1", role: "USER", email: "user@example.com" };
    next();
  },
}));

import { expenseRoutes } from "./expenses.routes";
import { errorHandler } from "../../middleware/error-handler";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use("/expenses", expenseRoutes);
  app.use(errorHandler);
  return app;
}

describe("GET /expenses query validation", () => {
  beforeEach(() => {
    findMany.mockReset().mockResolvedValue([]);
    count.mockReset().mockResolvedValue(0);
  });

  it.each([
    ["an unparseable date", "from=garbage"],
    ["an unknown category", "category=NOT_A_CATEGORY"],
    ["a malformed family member id", "familyMemberId=abc"],
  ])("answers 400 (not a Prisma 500) for %s", async (_label, query) => {
    const response = await request(buildApp()).get(`/expenses?${query}`);
    expect(response.status).toBe(400);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("includes the whole last day when `to` is a plain date", async () => {
    const response = await request(buildApp()).get("/expenses?from=2026-01-01&to=2026-01-31&category=FOOD");
    expect(response.status).toBe(200);
    const where = findMany.mock.calls[0][0].where;
    expect(where.category).toBe("FOOD");
    expect(where.date.gte.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(where.date.lte.toISOString()).toBe("2026-01-31T23:59:59.999Z");
  });

  it("ignores empty filter values the UI may send", async () => {
    const response = await request(buildApp()).get("/expenses?category=&from=&search=");
    expect(response.status).toBe(200);
    const where = findMany.mock.calls[0][0].where;
    expect(where.category).toBeUndefined();
    expect(where.date).toBeUndefined();
  });
});
