import { NewsCategory, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { logger } from "../../config/logger";
import { providerResult, trackJob } from "../../jobs/job-status";
import { NEWS_FEEDS, NewsFeed } from "./news.feeds";
import { ParsedNewsItem, mergeNewsItems, parseFeed } from "./news.util";

const USER_AGENT = "LifeTrackNewsBot/1.0 (personal finance app; RSS reader)";
const FETCH_TIMEOUT_MS = 12_000;
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const CONCURRENCY = 5;
/** Articles older than this are neither ingested nor kept. */
export const RETENTION_DAYS = 14;
/** A list request that finds the data older than this triggers a refresh. */
export const STALE_MS = 2 * 60 * 60 * 1000;

export interface NewsRefreshSummary {
  feedsOk: number;
  feedsFailed: number;
  fetched: number;
  inserted: number;
  removed: number;
}

export interface NewsListQuery {
  category?: NewsCategory;
  q?: string;
  page: number;
  limit: number;
}

let inflight: Promise<NewsRefreshSummary> | null = null;
let lastAttemptAt = 0;
let lastSuccessAt: Date | null = null;

async function fetchFeedXml(feed: NewsFeed): Promise<string> {
  const res = await fetch(feed.url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_FEED_BYTES) throw new Error("Feed is too large");
  const body = await res.text();
  if (body.length > MAX_FEED_BYTES) throw new Error("Feed is too large");
  return body;
}

/** Runs `task` over `values` with at most `limit` in flight, keeping results in input order. */
async function mapWithLimit<T, R>(values: T[], limit: number, task: (value: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(values.length);
  let next = 0;
  const worker = async () => {
    while (next < values.length) {
      const index = next++;
      results[index] = await task(values[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker));
  return results;
}

/**
 * `createMany(skipDuplicates)` leaves rows that already exist untouched, so articles stored before images were
 * captured (or before a feed started supplying one) would never get a picture. Fills in only missing images.
 */
async function backfillImages(items: ParsedNewsItem[]): Promise<void> {
  const imageByUrl = new Map(items.filter((item) => item.imageUrl).map((item) => [item.url, item.imageUrl as string]));
  if (!imageByUrl.size) return;
  const missing = await prisma.newsArticle.findMany({ where: { url: { in: [...imageByUrl.keys()] }, imageUrl: null }, select: { url: true } });
  if (!missing.length) return;
  await prisma.$transaction(missing.map(({ url }) => prisma.newsArticle.update({ where: { url }, data: { imageUrl: imageByUrl.get(url) } })));
}

async function runRefresh(now: Date): Promise<NewsRefreshSummary> {
  const oldestAllowed = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

  // One slot per feed, merged in feed order afterwards so the outcome never depends on which request finished first.
  const perFeed = await mapWithLimit(NEWS_FEEDS, CONCURRENCY, async (feed): Promise<ParsedNewsItem[] | null> => {
    try {
      return parseFeed(await fetchFeedXml(feed), feed, now, oldestAllowed);
    } catch (err) {
      logger.warn({ err, feed: feed.id }, "News feed could not be refreshed");
      return null;
    }
  });

  const byUrl = new Map<string, ParsedNewsItem>();
  for (const items of perFeed) {
    for (const item of items ?? []) {
      const existing = byUrl.get(item.url);
      byUrl.set(item.url, existing ? mergeNewsItems(existing, item) : item);
    }
  }

  const feedsOk = perFeed.filter((items) => items !== null).length;
  const summary: NewsRefreshSummary = { feedsOk, feedsFailed: perFeed.length - feedsOk, fetched: byUrl.size, inserted: 0, removed: 0 };
  // If nothing could be fetched, keep what we have rather than emptying the page over a network blip.
  if (feedsOk === 0) return summary;

  if (byUrl.size) {
    const { count } = await prisma.newsArticle.createMany({
      data: [...byUrl.values()].map((item) => ({ ...item, fetchedAt: now })),
      skipDuplicates: true,
    });
    summary.inserted = count;
    await backfillImages([...byUrl.values()]);
  }
  summary.removed = (await prisma.newsArticle.deleteMany({ where: { publishedAt: { lt: oldestAllowed } } })).count;
  lastSuccessAt = now;
  return summary;
}

/** Fetches every feed and stores new headlines. Concurrent callers share one run. */
function refreshNews(): Promise<NewsRefreshSummary> {
  if (inflight) return inflight;
  lastAttemptAt = Date.now();
  inflight = trackJob("news", () => runRefresh(new Date()), ({ feedsOk, feedsFailed }) =>
    providerResult(feedsOk, feedsFailed)).finally(() => {
    inflight = null;
  });
  return inflight;
}

/**
 * Keeps the list fresh without a background process being the only source: Render's free tier sleeps, so the
 * cron job may not have run. With nothing stored yet the caller waits for the first fetch; otherwise stale data
 * is served immediately while a refresh runs in the background.
 */
async function ensureFresh(): Promise<void> {
  if (Date.now() - lastAttemptAt < STALE_MS) return;
  const { _max } = await prisma.newsArticle.aggregate({ _max: { fetchedAt: true } });
  if (_max.fetchedAt && Date.now() - _max.fetchedAt.getTime() < STALE_MS) return;
  if (!_max.fetchedAt) {
    await refreshNews();
  } else {
    refreshNews().catch((err) => logger.error({ err }, "Background news refresh failed"));
  }
}

async function listNews(query: NewsListQuery) {
  try {
    await ensureFresh();
  } catch (err) {
    // A failed refresh must not hide headlines that are already stored.
    logger.error({ err }, "News refresh failed");
  }

  const where: Prisma.NewsArticleWhereInput = {
    ...(query.category ? { category: query.category } : {}),
    ...(query.q
      ? { OR: [{ title: { contains: query.q, mode: "insensitive" } }, { summary: { contains: query.q, mode: "insensitive" } }] }
      : {}),
  };

  const [items, total, latest] = await Promise.all([
    prisma.newsArticle.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: { id: true, url: true, title: true, summary: true, source: true, category: true, publishedAt: true, imageUrl: true },
    }),
    prisma.newsArticle.count({ where }),
    prisma.newsArticle.aggregate({ _max: { fetchedAt: true } }),
  ]);

  return { items, total, lastUpdatedAt: lastSuccessAt ?? latest._max.fetchedAt ?? null };
}

export const newsService = {
  refresh: refreshNews,
  list: listNews,
};

/** Test hook: clears the module-level refresh bookkeeping. */
export function resetNewsStateForTests(): void {
  inflight = null;
  lastAttemptAt = 0;
  lastSuccessAt = null;
}
