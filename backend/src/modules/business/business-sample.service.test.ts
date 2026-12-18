const prismaMock = {
  businessProfile: { findFirst: jest.fn(), findUniqueOrThrow: jest.fn(), delete: jest.fn() },
  $transaction: jest.fn(),
};
const accountingMock = { createBusiness: jest.fn() };
const manufacturingMock = { warehouses: jest.fn() };

jest.mock("../../config/prisma", () => ({ prisma: prismaMock }));
jest.mock("./business.accounting.service", () => ({ businessAccountingService: accountingMock }));
jest.mock("./manufacturing.service", () => ({ manufacturingService: manufacturingMock }));
jest.mock("./sales.service", () => ({ salesService: {} }));

import { Prisma } from "@prisma/client";
import { BUSINESS_DELETE_ORDER, businessSampleService } from "./business-sample.service";

const lowerFirst = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);

function recordingTransaction() {
  const calls: string[] = [];
  const tx: Record<string, unknown> = {};
  for (const model of BUSINESS_DELETE_ORDER) tx[lowerFirst(model)] = { deleteMany: jest.fn(async () => { calls.push(model); }) };
  tx.businessProfile = { delete: jest.fn(async () => { calls.push("BusinessProfile"); }) };
  prismaMock.$transaction.mockImplementation(async (run: (client: unknown) => Promise<unknown>) => run(tx));
  return calls;
}

describe("businessSampleService.removeSample", () => {
  beforeEach(() => jest.clearAllMocks());

  it("refuses to remove a business that is not a sample, so real books can never be bulk-deleted", async () => {
    prismaMock.businessProfile.findFirst.mockResolvedValue({ id: "biz-1", userId: "user-1", isSample: false });
    await expect(businessSampleService.removeSample("user-1", "biz-1")).rejects.toMatchObject({ statusCode: 400 });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("returns 404 for a business the user does not own", async () => {
    prismaMock.businessProfile.findFirst.mockResolvedValue(null);
    await expect(businessSampleService.removeSample("user-1", "biz-1")).rejects.toMatchObject({ statusCode: 404 });
    expect(prismaMock.businessProfile.findFirst).toHaveBeenCalledWith({ where: { id: "biz-1", userId: "user-1" } });
  });

  it("clears each child group in order and deletes the profile last, in a single transaction", async () => {
    prismaMock.businessProfile.findFirst.mockResolvedValue({ id: "biz-1", userId: "user-1", isSample: true });
    const calls = recordingTransaction();
    await expect(businessSampleService.removeSample("user-1", "biz-1")).resolves.toEqual({ message: "Sample business removed" });
    expect(calls).toEqual([...BUSINESS_DELETE_ORDER, "BusinessProfile"]);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe("businessSampleService.createSample", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns the existing sample instead of creating a second one", async () => {
    prismaMock.businessProfile.findFirst.mockResolvedValue({ id: "sample-1", isSample: true });
    await expect(businessSampleService.createSample("user-1")).resolves.toMatchObject({ id: "sample-1", currentUserRole: "OWNER" });
    expect(accountingMock.createBusiness).not.toHaveBeenCalled();
  });

  it("removes the half-built demo and rethrows the original error when seeding fails", async () => {
    prismaMock.businessProfile.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "sample-2", userId: "user-1", isSample: true });
    accountingMock.createBusiness.mockResolvedValue({ id: "sample-2" });
    manufacturingMock.warehouses.mockResolvedValue([]);
    const calls = recordingTransaction();

    await expect(businessSampleService.createSample("user-1")).rejects.toMatchObject({ statusCode: 400 });
    expect(accountingMock.createBusiness).toHaveBeenCalledWith("user-1", expect.objectContaining({ type: "RETAIL" }), { isSample: true });
    expect(calls.at(-1)).toBe("BusinessProfile");
  });
});

describe("business data removal order", () => {
  type Link = { child: string; parent: string; onDelete: string };
  const models = Prisma.dmmf.datamodel.models.filter((model) => model.name.startsWith("Business"));
  const names = new Set(models.map((model) => model.name));
  const links: Link[] = models.flatMap((child) => child.fields
    .filter((field) => field.kind === "object" && field.relationFromFields?.length && names.has(field.type))
    .map((field) => ({ child: child.name, parent: field.type, onDelete: field.relationOnDelete ?? (field.isRequired ? "Restrict" : "SetNull") })));

  /** Step at which a model's rows disappear: its own step, its nearest cascading parent's step, or Infinity when it only goes with the profile. */
  function clearedAt(model: string, seen = new Set<string>()): number {
    const own = BUSINESS_DELETE_ORDER.indexOf(model);
    if (own >= 0) return own;
    if (seen.has(model)) return Infinity;
    seen.add(model);
    const viaParents = links
      .filter((link) => link.child === model && link.onDelete === "Cascade" && link.parent !== "BusinessProfile")
      .map((link) => clearedAt(link.parent, seen));
    return viaParents.length ? Math.min(...viaParents) : Infinity;
  }

  it("only lists real models", () => {
    for (const model of BUSINESS_DELETE_ORDER) expect(names.has(model)).toBe(true);
  });

  it("removes every row before any row that a Restrict foreign key protects, so deleting a sample can never hit a constraint", () => {
    const protectedLinks = links.filter((link) => link.onDelete === "Restrict" && link.child !== link.parent);
    expect(protectedLinks.length).toBeGreaterThan(0);
    for (const link of protectedLinks) {
      expect({ link, childFirst: clearedAt(link.child) < clearedAt(link.parent) }).toEqual({ link, childFirst: true });
    }
  });
});
