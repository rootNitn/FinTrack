import path from "path";
import { RECEIPTS_DIR, resolveReceiptFile } from "./receipt-path.util";

describe("resolveReceiptFile", () => {
  it("resolves a server-generated receipt URL to a file inside the receipts directory", () => {
    const file = resolveReceiptFile("/uploads/receipts/1700000000000-123456.jpg");
    expect(file).toBe(path.resolve(RECEIPTS_DIR, "1700000000000-123456.jpg"));
  });

  it.each([
    "/.env",
    "../.env",
    "/uploads/receipts/../../.env",
    "/uploads/receipts/..",
    "/uploads/receipts/.hidden",
    "/uploads/receipts/sub/file.png",
    "/uploads/receipts/a\\..\\b.png",
    "/prisma/schema.prisma",
    "uploads/receipts/file.png",
    "",
  ])("refuses %p", (url) => {
    expect(resolveReceiptFile(url)).toBeNull();
  });
});
