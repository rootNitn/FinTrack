import path from "path";

/** Where uploaded expense receipts are stored on disk; also served publicly under `/uploads/receipts`. */
export const RECEIPTS_DIR = path.join(__dirname, "../../../uploads/receipts");

/** A receipt URL is always `/uploads/receipts/<server-generated file name>`. */
export const RECEIPT_URL_PATTERN = /^\/uploads\/receipts\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/**
 * Resolves a stored `receiptUrl` to its file on disk, or `null` when it is not a plain file inside
 * the receipts directory. `receiptUrl` is client-writable (create/update DTO, backup restore, AI
 * actions), so it must never be joined onto the filesystem unchecked — `../` would let a user
 * delete arbitrary server files when their expense is removed.
 */
export function resolveReceiptFile(receiptUrl: string): string | null {
  if (!RECEIPT_URL_PATTERN.test(receiptUrl)) return null;
  const root = path.resolve(RECEIPTS_DIR);
  const resolved = path.resolve(root, path.basename(receiptUrl));
  return path.dirname(resolved) === root ? resolved : null;
}
