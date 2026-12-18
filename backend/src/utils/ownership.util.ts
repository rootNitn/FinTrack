import { prisma } from "../config/prisma";
import { AppError } from "./app-error";

/** Ids in request bodies are only format-checked (uuid), so before writing them onto a user's row
 * (or adjusting that account's balance) the ids must be proven to belong to the same user. */
export async function assertOwnedBankAccount(userId: string, bankAccountId: string | null | undefined): Promise<void> {
  if (!bankAccountId) return;
  const found = await prisma.bankAccount.findFirst({ where: { id: bankAccountId, userId }, select: { id: true } });
  if (!found) throw AppError.badRequest("Bank account not found");
}

export async function assertOwnedFamilyMember(userId: string, familyMemberId: string | null | undefined): Promise<void> {
  if (!familyMemberId) return;
  const found = await prisma.familyMember.findFirst({ where: { id: familyMemberId, userId }, select: { id: true } });
  if (!found) throw AppError.badRequest("Family member not found");
}
