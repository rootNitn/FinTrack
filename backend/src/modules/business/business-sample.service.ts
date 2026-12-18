import { BusinessProductType, BusinessType, PaymentMode, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/app-error";
import { businessAccountingService } from "./business.accounting.service";
import { manufacturingService } from "./manufacturing.service";
import { salesService } from "./sales.service";

export const SAMPLE_BUSINESS_NAME = "Sample Kirana Store (demo)";

const SAMPLE_PRODUCTS = [
  { sku: "SMP-RICE", name: "Basmati Rice 1 kg", standardCost: 85, sellingPrice: 110, reorderLevel: 10, purchased: 40 },
  { sku: "SMP-DAL", name: "Toor Dal 1 kg", standardCost: 120, sellingPrice: 150, reorderLevel: 10, purchased: 30 },
  { sku: "SMP-OIL", name: "Sunflower Oil 1 L", standardCost: 130, sellingPrice: 160, reorderLevel: 8, purchased: 20 },
  // Bought 12 and sold 5 below, which leaves it under its reorder level so the low-stock hint has something to show.
  { sku: "SMP-TEA", name: "Tea 250 g", standardCost: 95, sellingPrice: 125, reorderLevel: 10, purchased: 12 },
] as const;

const DAY_MS = 86_400_000;

type DeleteStep = readonly [model: string, run: (tx: Prisma.TransactionClient, businessId: string) => Promise<unknown>];

/**
 * Children are removed before the rows they hold a Restrict foreign key to (journal lines -> accounts,
 * invoices -> customers, stock -> products and so on). Deleting the profile alone would trip those
 * constraints, so every group with such a link is cleared here first; the rest cascades from the profile.
 */
const DELETE_STEPS: readonly DeleteStep[] = [
  ["BusinessSalesReturn", (tx, businessId) => tx.businessSalesReturn.deleteMany({ where: { businessId } })],
  ["BusinessCreditNote", (tx, businessId) => tx.businessCreditNote.deleteMany({ where: { businessId } })],
  ["BusinessSalesOrder", (tx, businessId) => tx.businessSalesOrder.deleteMany({ where: { businessId } })],
  ["BusinessQuotation", (tx, businessId) => tx.businessQuotation.deleteMany({ where: { businessId } })],
  ["BusinessSalesInvoice", (tx, businessId) => tx.businessSalesInvoice.deleteMany({ where: { businessId } })],
  ["BusinessProductionOrder", (tx, businessId) => tx.businessProductionOrder.deleteMany({ where: { businessId } })],
  ["BusinessBom", (tx, businessId) => tx.businessBom.deleteMany({ where: { businessId } })],
  ["BusinessPurchaseOrder", (tx, businessId) => tx.businessPurchaseOrder.deleteMany({ where: { businessId } })],
  ["BusinessStockMovement", (tx, businessId) => tx.businessStockMovement.deleteMany({ where: { businessId } })],
  ["BusinessJournalEntry", (tx, businessId) => tx.businessJournalEntry.deleteMany({ where: { businessId } })],
  ["BusinessServiceProject", (tx, businessId) => tx.businessServiceProject.deleteMany({ where: { businessId } })],
];

/** Models cleared before the profile is deleted, in order; exported so a test can check it against the schema's foreign keys. */
export const BUSINESS_DELETE_ORDER: readonly string[] = DELETE_STEPS.map(([model]) => model);

export async function deleteBusinessData(tx: Prisma.TransactionClient, businessId: string) {
  for (const [, run] of DELETE_STEPS) await run(tx, businessId);
  await tx.businessProfile.delete({ where: { id: businessId } });
}

async function seedSampleShop(userId: string, businessId: string) {
  const [warehouse] = await manufacturingService.warehouses(userId, businessId);
  if (!warehouse) throw AppError.badRequest("Sample business is missing its default warehouse");

  const supplier = await manufacturingService.createSupplier(userId, { businessId, name: "Sample Wholesale Traders", openingDue: 0 });
  const products = [];
  for (const item of SAMPLE_PRODUCTS) {
    products.push(await manufacturingService.createProduct(userId, {
      businessId,
      sku: item.sku,
      name: item.name,
      type: BusinessProductType.FINISHED_GOOD,
      unit: "PCS",
      retailCategory: "Grocery",
      reorderLevel: item.reorderLevel,
      standardCost: item.standardCost,
      sellingPrice: item.sellingPrice,
    }));
  }
  const bySku = new Map(products.map((product) => [product.sku, product]));
  const product = (sku: string) => bySku.get(sku)!;

  const order = await manufacturingService.createPurchaseOrder(userId, {
    businessId,
    supplierId: supplier.id,
    orderNumber: "SMP-PO-001",
    lines: SAMPLE_PRODUCTS.map((item) => ({ productId: product(item.sku).id, orderedQuantity: item.purchased, unitCost: item.standardCost })),
  });
  await manufacturingService.receivePurchaseOrder(userId, order.id, {
    warehouseId: warehouse.id,
    received: order.lines.map((line) => ({ lineId: line.id, quantity: Number(line.orderedQuantity) })),
  });

  const sharma = await salesService.createCustomer(userId, { businessId, name: "Sharma Kirana (sample)", creditLimit: 0, openingReceivable: 0 });
  const walkIn = await salesService.createCustomer(userId, { businessId, name: "Walk-in customer (sample)", creditLimit: 0, openingReceivable: 0 });

  const now = new Date();
  const paid = await salesService.createInvoice(userId, {
    businessId,
    customerId: sharma.id,
    warehouseId: warehouse.id,
    invoiceNumber: "SMP-INV-001",
    issueDate: now,
    dueDate: now,
    discountAmount: 0,
    lines: [
      { productId: product("SMP-RICE").id, quantity: 6, unitPrice: 110, taxRate: 0 },
      { productId: product("SMP-DAL").id, quantity: 5, unitPrice: 150, taxRate: 0 },
    ],
  });
  await salesService.payInvoice(userId, paid.id, { amount: Number(paid.totalAmount), paymentDate: now, paymentMode: PaymentMode.CASH });

  await salesService.createInvoice(userId, {
    businessId,
    customerId: walkIn.id,
    warehouseId: warehouse.id,
    invoiceNumber: "SMP-INV-002",
    issueDate: now,
    dueDate: new Date(now.getTime() + 15 * DAY_MS),
    discountAmount: 0,
    lines: [
      { productId: product("SMP-TEA").id, quantity: 5, unitPrice: 125, taxRate: 0 },
      { productId: product("SMP-OIL").id, quantity: 4, unitPrice: 160, taxRate: 0 },
    ],
  });
}

async function removeSampleBusiness(userId: string, businessId: string) {
  const business = await prisma.businessProfile.findFirst({ where: { id: businessId, userId } });
  if (!business) throw AppError.notFound("Business not found");
  if (!business.isSample) throw AppError.badRequest("Only the sample business can be removed this way");
  await prisma.$transaction((tx) => deleteBusinessData(tx, businessId), { timeout: 30_000 });
}

export const businessSampleService = {
  /** Creates (or returns the existing) demo retail shop with stock, customers, a paid invoice and an unpaid one. */
  async createSample(userId: string) {
    const existing = await prisma.businessProfile.findFirst({ where: { userId, isSample: true }, include: { _count: { select: { accounts: true, journalEntries: true } } } });
    if (existing) return { ...existing, currentUserRole: "OWNER" as const };

    const created = await businessAccountingService.createBusiness(
      userId,
      { name: SAMPLE_BUSINESS_NAME, type: BusinessType.RETAIL, currency: "INR", fiscalYearStart: 4 },
      { isSample: true },
    );
    try {
      await seedSampleShop(userId, created.id);
    } catch (error) {
      // A half-filled demo would be confusing, so drop it and let the caller retry.
      await removeSampleBusiness(userId, created.id).catch(() => undefined);
      throw error;
    }
    const business = await prisma.businessProfile.findUniqueOrThrow({ where: { id: created.id }, include: { _count: { select: { accounts: true, journalEntries: true } } } });
    return { ...business, currentUserRole: "OWNER" as const };
  },

  async removeSample(userId: string, businessId: string) {
    await removeSampleBusiness(userId, businessId);
    return { message: "Sample business removed" };
  },
};
