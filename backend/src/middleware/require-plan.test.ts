const findUnique = jest.fn();
const update = jest.fn();
jest.mock("../config/prisma", () => ({ prisma: { user: { findUnique: (...a: unknown[]) => findUnique(...a), update: (...a: unknown[]) => update(...a) } } }));

import { requirePlan } from "./require-plan";

const run = async (plan: "PLUS" | "PRO", user?: { sub: string; role: "USER" | "ADMIN" }) => {
  const next = jest.fn();
  await requirePlan(plan)({ user: user && { ...user, email: "a@b.c" } } as never, {} as never, next);
  return next;
};

describe("requirePlan", () => {
  it("lets admins through without a database lookup", async () => {
    const next = await run("PRO", { sub: "u1", role: "ADMIN" });
    expect(next).toHaveBeenCalledWith();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("forwards database failures to next() instead of rejecting", async () => {
    findUnique.mockRejectedValue(new Error("connection lost"));
    const next = await run("PRO", { sub: "u1", role: "USER" });
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: "connection lost" }));
  });

  it("answers 401 (not a crash) when the account no longer exists", async () => {
    findUnique.mockResolvedValue(null);
    const next = await run("PLUS", { sub: "deleted-user", role: "USER" });
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it("downgrades an expired paid plan and then enforces the requirement", async () => {
    findUnique.mockResolvedValue({ planTier: "PRO", planExpiresAt: new Date("2020-01-01") });
    update.mockResolvedValue({});
    const next = await run("PLUS", { sub: "u1", role: "USER" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: { planTier: "FREE", planExpiresAt: null } }));
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it("allows a plan that satisfies the requirement", async () => {
    findUnique.mockResolvedValue({ planTier: "PRO", planExpiresAt: null });
    expect(await run("PLUS", { sub: "u1", role: "USER" })).toHaveBeenCalledWith();
  });
});
