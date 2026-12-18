import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { getLiveCagrRates, LIVE_CAGR_SOURCES, refreshLiveCagrRates } from "./live-return.service";

jest.mock("../../config/prisma", () => ({
  prisma: { marketRate: { findMany: jest.fn(), upsert: jest.fn() }, backgroundJobStatus: { upsert: jest.fn() } },
}));

describe("investment benchmark cache", () => {
  afterEach(() => jest.restoreAllMocks());

  it("returns stale and missing rates while one bounded refresh runs in the background", async () => {
    const asOf = new Date(Date.now() - 25 * 60 * 60 * 1000);
    jest.mocked(prisma.marketRate.findMany).mockResolvedValue([
      {
        id: "large-cap-cached",
        symbol: "CAGR_LARGE_CAP_FUND",
        label: "Large cap",
        price: new Prisma.Decimal(12),
        changeAmount: new Prisma.Decimal(0),
        changePercent: new Prisma.Decimal(0),
        unit: "5y",
        asOf,
        updatedAt: asOf,
      },
    ]);

    let finishProviderRequests!: (response: Response) => void;
    const providerResponse = new Promise<Response>((resolve) => {
      finishProviderRequests = resolve;
    });
    const fetchRates = jest.spyOn(globalThis, "fetch").mockReturnValue(providerResponse);
    const timeout = jest.spyOn(AbortSignal, "timeout");

    try {
      const rates = await getLiveCagrRates();
      expect(rates.LARGE_CAP_FUND).toEqual({ percent: 12, years: 5, asOf, isStale: true });
      expect(rates.MID_CAP_FUND).toBeUndefined();
      await getLiveCagrRates();
      expect(fetchRates).toHaveBeenCalledTimes(Object.keys(LIVE_CAGR_SOURCES).length);
      expect(timeout).toHaveBeenCalledWith(5_000);
      expect(fetchRates).toHaveBeenCalledWith(expect.any(String), { signal: expect.any(AbortSignal) });
      expect(prisma.marketRate.upsert).not.toHaveBeenCalled();
    } finally {
      finishProviderRequests({ ok: true, json: async () => ({}) } as Response);
      await refreshLiveCagrRates();
    }

    await getLiveCagrRates();
    expect(fetchRates).toHaveBeenCalledTimes(Object.keys(LIVE_CAGR_SOURCES).length);
  });
});
