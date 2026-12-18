import { PlanTier } from '../models/auth.model';

/**
 * The plan a user can actually use right now. The server downgrades an expired subscription lazily
 * (on the next plan-gated request), so the profile loaded at sign-in can still say `PRO` after
 * `planExpiresAt` has passed — treat that as FREE instead of showing paid features that would 403.
 */
export function effectivePlanTier(user: { planTier: PlanTier; planExpiresAt: string | null } | null, now: number): PlanTier {
  if (!user) return 'FREE';
  if (user.planTier === 'FREE' || !user.planExpiresAt) return user.planTier;
  const expiresAt = Date.parse(user.planExpiresAt);
  return Number.isFinite(expiresAt) && expiresAt <= now ? 'FREE' : user.planTier;
}
