import express from "express";
import request from "supertest";

const prismaMock = {
  newsArticle: { findMany: jest.fn(), count: jest.fn(), aggregate: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn() },
};
jest.mock("../../config/prisma", () => ({ prisma: prismaMock }));

import { signAccessToken } from "../../utils/jwt";
import { errorHandler } from "../../middleware/error-handler";
import { newsRoutes } from "./news.routes";

function app() {
  const server = express();
  server.use(express.json());
  server.use("/news", newsRoutes);
  server.use(errorHandler);
  return server;
}

const token = () => signAccessToken({ sub: "user-1", email: "u@example.invalid", role: "USER" });

describe("GET /news", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.newsArticle.findMany.mockResolvedValue([]);
    prismaMock.newsArticle.count.mockResolvedValue(0);
    prismaMock.newsArticle.aggregate.mockResolvedValue({ _max: { fetchedAt: new Date() } });
  });

  it("requires authentication", async () => {
    expect((await request(app()).get("/news")).status).toBe(401);
  });

  it("returns items with pagination meta and defaults page/limit", async () => {
    prismaMock.newsArticle.count.mockResolvedValue(45);
    const res = await request(app()).get("/news").set("Authorization", `Bearer ${token()}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ items: [], lastUpdatedAt: expect.any(String) });
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 45, totalPages: 3 });
  });

  it("treats empty query values as not provided", async () => {
    const res = await request(app()).get("/news?category=&q=&page=2&limit=5").set("Authorization", `Bearer ${token()}`);

    expect(res.status).toBe(200);
    expect(prismaMock.newsArticle.findMany.mock.calls[0][0]).toMatchObject({ skip: 5, take: 5, where: {} });
  });

  it("rejects an unknown category, an oversized page size and an overlong search with 400 instead of failing", async () => {
    const auth = { Authorization: `Bearer ${token()}` };
    expect((await request(app()).get("/news?category=CRYPTO").set(auth)).status).toBe(400);
    expect((await request(app()).get("/news?limit=500").set(auth)).status).toBe(400);
    expect((await request(app()).get("/news?page=0").set(auth)).status).toBe(400);
    expect((await request(app()).get(`/news?q=${"x".repeat(81)}`).set(auth)).status).toBe(400);
    expect(prismaMock.newsArticle.findMany).not.toHaveBeenCalled();
  });
});
