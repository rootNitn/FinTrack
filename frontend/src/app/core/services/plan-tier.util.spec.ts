import { effectivePlanTier } from './plan-tier.util';

describe('effectivePlanTier', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');

  it('keeps an active paid plan', () => {
    expect(effectivePlanTier({ planTier: 'PRO', planExpiresAt: '2026-07-01T00:00:00Z' }, now)).toBe('PRO');
    expect(effectivePlanTier({ planTier: 'PLUS', planExpiresAt: null }, now)).toBe('PLUS');
  });

  it('treats an expired paid plan as FREE', () => {
    expect(effectivePlanTier({ planTier: 'PRO', planExpiresAt: '2026-06-15T11:59:59Z' }, now)).toBe('FREE');
    expect(effectivePlanTier({ planTier: 'PLUS', planExpiresAt: '2026-01-01T00:00:00Z' }, now)).toBe('FREE');
  });

  it('is FREE when signed out or already on the free plan', () => {
    expect(effectivePlanTier(null, now)).toBe('FREE');
    expect(effectivePlanTier({ planTier: 'FREE', planExpiresAt: '2020-01-01T00:00:00Z' }, now)).toBe('FREE');
  });

  it('ignores an unparseable expiry rather than downgrading', () => {
    expect(effectivePlanTier({ planTier: 'PRO', planExpiresAt: 'not-a-date' }, now)).toBe('PRO');
  });
});
