const prismaMock = {
  businessProfile: { findFirst: jest.fn() },
  businessWarehouse: { findMany: jest.fn(), create: jest.fn() },
  businessProduct: { findMany: jest.fn() },
  businessBom: { findMany: jest.fn() },
};

jest.mock("../../config/prisma", () => ({ prisma: prismaMock }));

import { manufacturingService } from "./manufacturing.service";

const business = (type: string) => prismaMock.businessProfile.findFirst.mockResolvedValue({ id: "biz-1", userId: "user-1", type });

describe("business type gating in manufacturingService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.businessWarehouse.findMany.mockResolvedValue([]);
    prismaMock.businessWarehouse.create.mockResolvedValue({ id: "wh-1" });
    prismaMock.businessProduct.findMany.mockResolvedValue([]);
    prismaMock.businessBom.findMany.mockResolvedValue([]);
  });

  it("lets a retail business manage the shared inventory (warehouses, products)", async () => {
    business("RETAIL");
    await expect(manufacturingService.warehouses("user-1", "biz-1")).resolves.toEqual([]);
    await expect(manufacturingService.createWarehouse("user-1", { businessId: "biz-1", name: "Shop" })).resolves.toMatchObject({ id: "wh-1" });
    await expect(manufacturingService.products("user-1", "biz-1")).resolves.toEqual([]);
  });

  it("keeps BOMs manufacturing-only", async () => {
    business("RETAIL");
    await expect(manufacturingService.boms("user-1", "biz-1")).rejects.toMatchObject({ statusCode: 403 });
    business("MANUFACTURING");
    await expect(manufacturingService.boms("user-1", "biz-1")).resolves.toEqual([]);
  });

  it("rejects inventory workflows for services businesses and allows them for mixed ones", async () => {
    business("SERVICES");
    await expect(manufacturingService.warehouses("user-1", "biz-1")).rejects.toMatchObject({ statusCode: 403 });
    business("MIXED");
    await expect(manufacturingService.warehouses("user-1", "biz-1")).resolves.toEqual([]);
    await expect(manufacturingService.boms("user-1", "biz-1")).resolves.toEqual([]);
  });
});
