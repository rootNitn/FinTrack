import { newsTimeAgo } from './news-time.util';

describe('newsTimeAgo', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('uses minutes, hours and "Yesterday" for recent items', () => {
    expect(newsTimeAgo(ago(20_000), now)).toBe('just now');
    expect(newsTimeAgo(ago(5 * 60_000), now)).toBe('5 min ago');
    expect(newsTimeAgo(ago(3 * 3_600_000 + 1_000), now)).toBe('3 h ago');
    expect(newsTimeAgo(ago(30 * 3_600_000), now)).toBe('Yesterday');
  });

  it('shows a short date for anything older', () => {
    expect(newsTimeAgo('2026-12-05T08:00:00Z', now)).toBe('5 Dec');
  });

  it('treats a future timestamp as "just now" and bad input as empty', () => {
    expect(newsTimeAgo(new Date(now + 600_000).toISOString(), now)).toBe('just now');
    expect(newsTimeAgo('not a date', now)).toBe('');
    expect(newsTimeAgo(null, now)).toBe('');
  });
});
