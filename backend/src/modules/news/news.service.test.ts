const prismaMock = {
  backgroundJobStatus: { upsert: jest.fn() },
  newsArticle: {
    createMany: jest.fn(),
    deleteMany: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
    aggregate: jest.fn(),
  },
  $transaction: jest.fn(),
};

jest.mock("../../config/prisma", () => ({ prisma: prismaMock }));

import { NEWS_FEEDS } from "./news.feeds";
import { STALE_MS, newsService, resetNewsStateForTests } from "./news.service";

const HOUR = 60 * 60 * 1000;
const pubDate = () => new Date().toUTCString();

const rssWith = (title: string, link: string) =>
  `<?xml version="1.0"?><rss version="2.0"><channel><item><title>${title}</title><link>${link}</link><pubDate>${pubDate()}</pubDate></item></channel></rss>`;

function mockFeeds(responder: (url: string) => { ok: boolean; status?: number; body?: string } | Error) {
  return jest.spyOn(global, "fetch").mockImplementation(async (input) => {
    const result = responder(String(input));
    if (result instanceof Error) throw result;
    return { ok: result.ok, status: result.status ?? (result.ok ? 200 : 500), headers: new Headers(), text: async () => result.body ?? "" } as Response;
  });
}

const listQuery = { page: 1, limit: 20 };

describe("newsService.refresh", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    resetNewsStateForTests();
    prismaMock.newsArticle.createMany.mockResolvedValue({ count: 1 });
    prismaMock.newsArticle.deleteMany.mockResolvedValue({ count: 0 });
  });

  it("stores one row per article and keeps the most specific category when feeds overlap", async () => {
    // Every feed returns the same story; the stocks feed is more specific than the general markets feed.
    mockFeeds(() => ({ ok: true, body: rssWith("Company announces new plant", "https://example.com/story?utm_source=rss") }));

    const summary = await newsService.refresh();

    expect(summary).toMatchObject({ feedsOk: NEWS_FEEDS.length, feedsFailed: 0, fetched: 1, inserted: 1 });
    const { data, skipDuplicates } = prismaMock.newsArticle.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ url: "https://example.com/story", category: "STOCKS" });
  });

  it("tolerates individual feed failures and still stores the rest", async () => {
    mockFeeds((url) => (url.includes("livemint") ? new Error("network down") : url.includes("rbi.org.in") ? { ok: false, status: 403 } : { ok: true, body: rssWith("Headline", "https://example.com/h") }));

    const summary = await newsService.refresh();

    expect(summary.feedsFailed).toBe(4); // 3 Mint feeds + RBI
    expect(prismaMock.backgroundJobStatus.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { jobId: "news" },
      update: expect.objectContaining({ result: "PARTIAL", lastSuccessAt: undefined }),
    }));
    expect(summary.feedsOk).toBe(NEWS_FEEDS.length - 4);
    expect(prismaMock.newsArticle.createMany).toHaveBeenCalled();
  });

  it("changes nothing when every feed fails, instead of emptying the page", async () => {
    mockFeeds(() => new Error("offline"));

    const summary = await newsService.refresh();

    expect(summary).toMatchObject({ feedsOk: 0, feedsFailed: NEWS_FEEDS.length, inserted: 0, removed: 0 });
    expect(prismaMock.newsArticle.createMany).not.toHaveBeenCalled();
    expect(prismaMock.newsArticle.deleteMany).not.toHaveBeenCalled();
  });

  it("prunes articles past the retention window after a successful fetch", async () => {
    mockFeeds(() => ({ ok: true, body: rssWith("Headline", "https://example.com/h") }));
    prismaMock.newsArticle.deleteMany.mockResolvedValue({ count: 7 });

    const summary = await newsService.refresh();

    expect(summary.removed).toBe(7);
    const { where } = prismaMock.newsArticle.deleteMany.mock.calls[0][0];
    expect(where.publishedAt.lt).toBeInstanceOf(Date);
  });

  it("shares a single run between concurrent callers", async () => {
    const spy = mockFeeds(() => ({ ok: true, body: rssWith("Headline", "https://example.com/h") }));

    await Promise.all([newsService.refresh(), newsService.refresh(), newsService.refresh()]);

    expect(spy).toHaveBeenCalledTimes(NEWS_FEEDS.length);
  });

  it("ignores oversized feeds", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, status: 200, headers: new Headers({ "content-length": String(50 * 1024 * 1024) }), text: async () => "" } as Response);

    const summary = await newsService.refresh();

    expect(summary.feedsOk).toBe(0);
  });

  describe("article pictures", () => {
    const picture = "https://www.livemint.com/lm-img/a.jpg";
    const rssWithPicture = `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>Headline</title><link>https://example.com/h</link><pubDate>${pubDate()}</pubDate><media:content medium="image" url="${picture}"/></item></channel></rss>`;

    beforeEach(() => {
      prismaMock.$transaction.mockImplementation(async (operations: unknown[]) => Promise.all(operations));
      prismaMock.newsArticle.update.mockImplementation((args: unknown) => args);
    });

    it("stores the picture with a new article", async () => {
      mockFeeds(() => ({ ok: true, body: rssWithPicture }));
      prismaMock.newsArticle.findMany.mockResolvedValue([]);

      await newsService.refresh();

      expect(prismaMock.newsArticle.createMany.mock.calls[0][0].data[0]).toMatchObject({ url: "https://example.com/h", imageUrl: picture });
    });

    it("adds the picture to an article that was stored without one, and only to those", async () => {
      mockFeeds(() => ({ ok: true, body: rssWithPicture }));
      prismaMock.newsArticle.findMany.mockResolvedValue([{ url: "https://example.com/h" }]);

      await newsService.refresh();

      expect(prismaMock.newsArticle.findMany).toHaveBeenCalledWith({ where: { url: { in: ["https://example.com/h"] }, imageUrl: null }, select: { url: true } });
      expect(prismaMock.newsArticle.update).toHaveBeenCalledTimes(1);
      expect(prismaMock.newsArticle.update).toHaveBeenCalledWith({ where: { url: "https://example.com/h" }, data: { imageUrl: picture } });
    });

    it("does not touch the database for pictures when the feeds supply none", async () => {
      mockFeeds(() => ({ ok: true, body: rssWith("Headline", "https://example.com/h") }));

      await newsService.refresh();

      expect(prismaMock.newsArticle.findMany).not.toHaveBeenCalled();
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });
  });
});

describe("newsService.list", () => {
  const stored = [{ id: "1", url: "https://example.com/1", title: "One", summary: null, source: "Mint", category: "STOCKS", publishedAt: new Date(), imageUrl: null }];

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    resetNewsStateForTests();
    prismaMock.newsArticle.findMany.mockResolvedValue(stored);
    prismaMock.newsArticle.count.mockResolvedValue(41);
    prismaMock.newsArticle.createMany.mockResolvedValue({ count: 0 });
    prismaMock.newsArticle.deleteMany.mockResolvedValue({ count: 0 });
  });

  const fetchSpy = () => mockFeeds(() => ({ ok: true, body: rssWith("Headline", "https://example.com/h") }));

  it("filters, searches and paginates newest first", async () => {
    prismaMock.newsArticle.aggregate.mockResolvedValue({ _max: { fetchedAt: new Date() } });
    fetchSpy();

    const result = await newsService.list({ category: "BONDS", q: "repo", page: 3, limit: 10 });

    const args = prismaMock.newsArticle.findMany.mock.calls[0][0];
    expect(args).toMatchObject({ skip: 20, take: 10, orderBy: [{ publishedAt: "desc" }, { id: "asc" }] });
    expect(args.where.category).toBe("BONDS");
    expect(args.where.OR).toEqual([{ title: { contains: "repo", mode: "insensitive" } }, { summary: { contains: "repo", mode: "insensitive" } }]);
    expect(result.items).toEqual(stored);
    expect(result.total).toBe(41);
  });

  it("does not refresh when the stored headlines are recent", async () => {
    prismaMock.newsArticle.aggregate.mockResolvedValue({ _max: { fetchedAt: new Date(Date.now() - HOUR) } });
    const spy = fetchSpy();

    await newsService.list(listQuery);

    expect(spy).not.toHaveBeenCalled();
  });

  it("waits for the first fetch when nothing is stored yet", async () => {
    prismaMock.newsArticle.aggregate.mockResolvedValue({ _max: { fetchedAt: null } });
    const spy = fetchSpy();

    await newsService.list(listQuery);

    expect(spy).toHaveBeenCalledTimes(NEWS_FEEDS.length);
    expect(prismaMock.newsArticle.createMany).toHaveBeenCalled();
  });

  it("serves stale headlines immediately and refreshes in the background", async () => {
    prismaMock.newsArticle.aggregate.mockResolvedValue({ _max: { fetchedAt: new Date(Date.now() - STALE_MS - HOUR) } });
    const spy = fetchSpy();

    const result = await newsService.list(listQuery);

    expect(result.items).toEqual(stored);
    expect(spy.mock.calls.length).toBeGreaterThan(0); // refresh was started
    await newsService.refresh(); // joins the in-flight run so the test leaves nothing running
  });

  it("does not hammer the feeds: after one attempt it will not refresh again within the stale window", async () => {
    prismaMock.newsArticle.aggregate.mockResolvedValue({ _max: { fetchedAt: null } });
    const spy = mockFeeds(() => new Error("offline"));

    await newsService.list(listQuery);
    const callsAfterFirst = spy.mock.calls.length;
    await newsService.list(listQuery);

    expect(spy.mock.calls.length).toBe(callsAfterFirst);
  });

  it("still returns stored headlines if the refresh itself blows up", async () => {
    prismaMock.newsArticle.aggregate.mockResolvedValueOnce({ _max: { fetchedAt: null } }).mockResolvedValue({ _max: { fetchedAt: null } });
    mockFeeds(() => ({ ok: true, body: rssWith("Headline", "https://example.com/h") }));
    prismaMock.newsArticle.createMany.mockRejectedValue(new Error("db down"));

    const result = await newsService.list(listQuery);

    expect(result.items).toEqual(stored);
  });
});
