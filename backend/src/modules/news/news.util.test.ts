import { NewsCategory } from "@prisma/client";
import { NEWS_FEEDS, NewsFeed, isTrustedPublisher, normalizePublisher } from "./news.feeds";
import { canonicalUrl, classifyNews, cleanText, mergeNewsItems, parseFeed, parseNewsDate, pickMoreSpecific, safeImageUrl } from "./news.util";

const NOW = new Date("2026-12-10T09:00:00Z");
const OLDEST = new Date("2026-11-26T09:00:00Z");
const feed = (overrides: Partial<NewsFeed> = {}): NewsFeed => ({
  id: "test", source: "Test Paper", url: "https://example.com/rss", category: NewsCategory.MARKETS, ...overrides,
});

const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>${items}</channel></rss>`;

describe("cleanText", () => {
  it("strips markup and comments, decodes (double-encoded) entities and collapses whitespace", () => {
    expect(cleanText("<![CDATA[<p>Sensex &amp;amp; Nifty   fall</p>]]>", 200)).toBe("Sensex & Nifty fall");
    expect(cleanText("(Amount in ₹ crore) <!-- MONEY MARKETS @ --> Overnight &#8377;5", 200)).toBe("(Amount in ₹ crore) Overnight ₹5");
  });

  it("keeps a bare '<' that is not a tag and truncates on a word boundary", () => {
    expect(cleanText("Nifty <24000 as FIIs sell", 200)).toBe("Nifty <24000 as FIIs sell");
    const long = cleanText("word ".repeat(100), 40);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("canonicalUrl", () => {
  it("accepts http(s) links, drops tracking parameters and fragments", () => {
    expect(canonicalUrl("https://economictimes.indiatimes.com/a/b.cms?from=mdr&utm_source=rss&id=7#top")).toBe("https://economictimes.indiatimes.com/a/b.cms?id=7");
  });

  it("rejects anything that is not a plain web link", () => {
    expect(canonicalUrl("javascript:alert(1)")).toBeNull();
    expect(canonicalUrl("data:text/html,hi")).toBeNull();
    expect(canonicalUrl("not a url")).toBeNull();
    expect(canonicalUrl("")).toBeNull();
  });
});

describe("parseNewsDate", () => {
  it("parses RSS dates and SEBI's '09 Dec, 2026 +0530' form, and rejects junk", () => {
    expect(parseNewsDate("Thu, 10 Dec 2026 13:15:48 +0530")?.toISOString()).toBe("2026-12-10T07:45:48.000Z");
    expect(parseNewsDate("09 Dec, 2026 +0530")?.toISOString()).toBe("2026-12-08T18:30:00.000Z");
    expect(parseNewsDate("garbage")).toBeNull();
    expect(parseNewsDate(undefined)).toBeNull();
  });
});

describe("parseFeed - RSS", () => {
  it("normalises items and skips the ones it cannot use", () => {
    const xml = rss(`
      <item><title><![CDATA[Sensex &amp; Nifty close higher]]></title><link>https://example.com/a?utm_source=x</link>
        <description><![CDATA[<p>Benchmarks ended <b>higher</b> on Thursday.</p>]]></description><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>
      <item><title>No date</title><link>https://example.com/nodate</link></item>
      <item><title>Unsafe link</title><link>javascript:alert(1)</link><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>
      <item><title>Too old</title><link>https://example.com/old</link><pubDate>Mon, 01 Jan 2024 12:00:00 +0530</pubDate></item>
      <item><title>Future dated</title><link>https://example.com/future</link><pubDate>Fri, 01 Jan 2027 12:00:00 +0530</pubDate></item>
      <item><title></title><link>https://example.com/notitle</link><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>`);

    const items = parseFeed(xml, feed(), NOW, OLDEST);

    expect(items.map((i) => i.url)).toEqual(["https://example.com/a", "https://example.com/future"]);
    expect(items[0]).toMatchObject({ title: "Sensex & Nifty close higher", summary: "Benchmarks ended higher on Thursday.", source: "Test Paper" });
    expect(items[1].publishedAt).toEqual(NOW);
  });

  it("drops a description that merely repeats the headline, and honours noSummary", () => {
    const xml = rss(`<item><title>RBI keeps repo rate unchanged</title><link>https://example.com/r</link><description>RBI keeps repo rate unchanged</description><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>`);
    expect(parseFeed(xml, feed(), NOW, OLDEST)[0].summary).toBeNull();

    const table = rss(`<item><title>Money Market Operations</title><link>https://example.com/m</link><description>(Amount in crore) &lt;!-- x --&gt; Volume 7,50,162</description><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>`);
    expect(parseFeed(table, feed({ noSummary: true }), NOW, OLDEST)[0].summary).toBeNull();
  });

  it("handles a single item (not an array) and a feed with no items", () => {
    const single = rss(`<item><title>Only one</title><link>https://example.com/1</link><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>`);
    expect(parseFeed(single, feed(), NOW, OLDEST)).toHaveLength(1);
    expect(parseFeed(rss(""), feed(), NOW, OLDEST)).toEqual([]);
  });

  it("drops headlines matching the feed's excludeTitle pattern", () => {
    const xml = rss(`
      <item><title>Settlement Order In the matter of PL Capital</title><link>https://example.com/o1</link><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>
      <item><title>SEBI board approves new framework for mutual funds</title><link>https://example.com/o2</link><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>`);
    const items = parseFeed(xml, feed({ excludeTitle: /\b(settlement order|in the matter of)\b/i }), NOW, OLDEST);
    expect(items.map((i) => i.url)).toEqual(["https://example.com/o2"]);
  });

  it("keeps numeric-looking titles as text", () => {
    const xml = rss(`<item><title>2026</title><link>https://example.com/n</link><pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate></item>`);
    expect(parseFeed(xml, feed(), NOW, OLDEST)[0].title).toBe("2026");
  });
});

describe("safeImageUrl", () => {
  it("accepts publisher CDN images and upgrades http to https", () => {
    expect(safeImageUrl("https://img.etimg.com/photo/msid-1,imgsize-2.cms")).toBe("https://img.etimg.com/photo/msid-1,imgsize-2.cms");
    expect(safeImageUrl("http://www.livemint.com/lm-img/a.jpg")).toBe("https://www.livemint.com/lm-img/a.jpg");
  });

  it("rejects other hosts, look-alike hosts, credentials and non-web schemes", () => {
    expect(safeImageUrl("https://tracker.example.com/pixel.gif")).toBeNull();
    expect(safeImageUrl("https://img.etimg.com.evil.example/a.jpg")).toBeNull();
    expect(safeImageUrl("https://user:pass@img.etimg.com/a.jpg")).toBeNull();
    expect(safeImageUrl("javascript:alert(1)")).toBeNull();
    expect(safeImageUrl("data:image/png;base64,AAAA")).toBeNull();
    expect(safeImageUrl("")).toBeNull();
    expect(safeImageUrl(null)).toBeNull();
  });
});

describe("parseFeed - images", () => {
  const date = "<pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate>";
  const withMedia = (inner: string) =>
    `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>${`<item><title>Headline</title><link>https://example.com/h</link>${date}${inner}</item>`}</channel></rss>`;
  const imageOfFirst = (inner: string, f: NewsFeed = feed()) => parseFeed(withMedia(inner), f, NOW, OLDEST)[0].imageUrl;

  it("reads an image enclosure (Economic Times style)", () => {
    expect(imageOfFirst(`<enclosure type="image/jpeg" url="https://img.etimg.com/photo/msid-9,imgsize-1.cms" length="0"/>`)).toBe("https://img.etimg.com/photo/msid-9,imgsize-1.cms");
  });

  it("reads media:content (Mint, BusinessLine style) and falls back to media:thumbnail", () => {
    expect(imageOfFirst(`<media:content height="900" medium="image" url="https://www.livemint.com/lm-img/a.jpg" width="1600"/>`)).toBe("https://www.livemint.com/lm-img/a.jpg");
    expect(imageOfFirst(`<media:thumbnail url="https://bl-i.thgim.com/public/x/y.jpg"/>`)).toBe("https://bl-i.thgim.com/public/x/y.jpg");
  });

  it("skips non-image media and images from hosts that are not allowed, then uses the next usable one", () => {
    const xml = `<media:content medium="video" url="https://www.livemint.com/v.mp4"/>
      <enclosure type="audio/mpeg" url="https://img.etimg.com/podcast.mp3" length="0"/>
      <media:content medium="image" url="https://cdn.unknown.example/a.jpg"/>
      <media:content medium="image" url="https://www.livemint.com/lm-img/ok.jpg"/>`;
    expect(imageOfFirst(xml)).toBe("https://www.livemint.com/lm-img/ok.jpg");
  });

  it("is null when the item has no usable picture, and for aggregator feeds", () => {
    expect(imageOfFirst("")).toBeNull();
    expect(imageOfFirst(`<enclosure type="image/jpeg" url="https://tracker.example.com/p.gif" length="0"/>`)).toBeNull();
    const aggregator = feed({ source: "Google News", aggregator: true });
    const xml = withMedia(`<source url="https://x.example">Reuters</source><media:content medium="image" url="https://www.livemint.com/lm-img/a.jpg"/>`);
    expect(parseFeed(xml, aggregator, NOW, OLDEST)[0].imageUrl).toBeNull();
  });
});

describe("parseFeed - Atom", () => {
  it("reads the alternate link href and the updated date", () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry>
      <title>Atom headline</title><link rel="self" href="https://example.com/self"/><link rel="alternate" href="https://example.com/atom-1"/>
      <updated>2026-12-10T05:00:00Z</updated><summary>Atom summary</summary></entry></feed>`;
    const [item] = parseFeed(xml, feed(), NOW, OLDEST);
    expect(item).toMatchObject({ url: "https://example.com/atom-1", title: "Atom headline", summary: "Atom summary" });
  });
});

describe("parseFeed - aggregator (Google News)", () => {
  const gn = feed({ source: "Google News", aggregator: true, category: NewsCategory.BONDS });
  const item = (title: string, source: string) =>
    `<item><title>${title}</title><link>https://news.google.com/rss/articles/${encodeURIComponent(title)}</link><description>&lt;ol&gt;&lt;li&gt;related&lt;/li&gt;&lt;/ol&gt;</description>
      <pubDate>Thu, 10 Dec 2026 12:00:00 +0530</pubDate><source url="https://x.example">${source}</source></item>`;

  it("uses the per-item publisher, strips it from the headline and never shows the related-links description", () => {
    const xml = rss(item("Indian bonds lose steam - Livemint", "Livemint") + item("Gold slips - bfsi.economictimes.indiatimes.com", "bfsi.economictimes.indiatimes.com"));
    const items = parseFeed(xml, gn, NOW, OLDEST);
    expect(items.map((i) => [i.title, i.source, i.summary])).toEqual([
      ["Indian bonds lose steam", "Mint", null],
      ["Gold slips", "ET BFSI", null],
    ]);
  });

  it("drops publishers that are not on the allow-list", () => {
    const xml = rss(item("Buy this coin now - Totally Legit Finance", "Totally Legit Finance") + item("RBI holds rates - Reuters", "Reuters"));
    expect(parseFeed(xml, gn, NOW, OLDEST).map((i) => i.source)).toEqual(["Reuters"]);
  });
});

describe("publisher normalisation", () => {
  it("maps the different names a publisher appears under to one", () => {
    expect(normalizePublisher("The Economic Times")).toBe("Economic Times");
    expect(normalizePublisher("www.livemint.com")).toBe("www.livemint.com".replace(/^www\./, ""));
    expect(normalizePublisher("Livemint")).toBe("Mint");
    expect(isTrustedPublisher("Moneycontrol.com")).toBe(true);
    expect(isTrustedPublisher("tmgm.com")).toBe(false);
  });
});

describe("classifyNews", () => {
  it("keeps the category of a specific feed", () => {
    expect(classifyNews("Gold rate today", null, NewsCategory.STOCKS)).toBe(NewsCategory.STOCKS);
  });

  it("moves headlines from general feeds to the topic they are about", () => {
    expect(classifyNews("Indian bond yields ease before 10-year auction", null, NewsCategory.MARKETS)).toBe(NewsCategory.BONDS);
    expect(classifyNews("Sectoral debt funds: returns and risks", null, NewsCategory.PERSONAL_FINANCE)).toBe(NewsCategory.MUTUAL_FUNDS);
    expect(classifyNews("Gold rate today in Delhi", null, NewsCategory.PERSONAL_FINANCE)).toBe(NewsCategory.COMMODITIES);
    expect(classifyNews("New ITR deadline: what taxpayers should know", null, NewsCategory.ECONOMY)).toBe(NewsCategory.PERSONAL_FINANCE);
  });

  it("separates market wraps from single-company stock news", () => {
    expect(classifyNews("Sensex, Nifty fall as IT stocks drag", null, NewsCategory.MARKETS)).toBe(NewsCategory.MARKETS);
    expect(classifyNews("Glass Wall Systems share price jumps 17%", null, NewsCategory.MARKETS)).toBe(NewsCategory.STOCKS);
    expect(classifyNews("Rupee jumps against dollar", null, NewsCategory.MARKETS)).toBe(NewsCategory.MARKETS);
  });

  it("does not turn economy news into stock news", () => {
    expect(classifyNews("Company shares rise after GDP data", null, NewsCategory.ECONOMY)).toBe(NewsCategory.ECONOMY);
  });
});

describe("pickMoreSpecific", () => {
  const base = { url: "u", title: "t", summary: null, source: "s", publishedAt: NOW, imageUrl: null };
  it("prefers a specific topic over a general one and keeps the first on a tie", () => {
    const markets = { ...base, category: NewsCategory.MARKETS };
    const stocks = { ...base, category: NewsCategory.STOCKS };
    const mf = { ...base, category: NewsCategory.MUTUAL_FUNDS };
    expect(pickMoreSpecific(markets, stocks)).toBe(stocks);
    expect(pickMoreSpecific(stocks, markets)).toBe(stocks);
    expect(pickMoreSpecific(stocks, mf)).toBe(stocks);
  });
});

describe("mergeNewsItems", () => {
  const base = { url: "u", title: "t", summary: null, source: "s", publishedAt: NOW };
  const picture = "https://www.livemint.com/lm-img/a.jpg";

  it("keeps the more specific category and borrows a picture from the other copy", () => {
    const markets = { ...base, category: NewsCategory.MARKETS, imageUrl: picture };
    const stocks = { ...base, category: NewsCategory.STOCKS, imageUrl: null };
    expect(mergeNewsItems(markets, stocks)).toMatchObject({ category: NewsCategory.STOCKS, imageUrl: picture });
    expect(mergeNewsItems(stocks, markets)).toMatchObject({ category: NewsCategory.STOCKS, imageUrl: picture });
  });

  it("returns the winner unchanged when it already has a picture", () => {
    const stocks = { ...base, category: NewsCategory.STOCKS, imageUrl: picture };
    expect(mergeNewsItems(stocks, { ...base, category: NewsCategory.MARKETS, imageUrl: "https://img.etimg.com/other.cms" })).toBe(stocks);
  });
});

describe("feed catalogue", () => {
  it("has unique ids and https URLs", () => {
    expect(new Set(NEWS_FEEDS.map((f) => f.id)).size).toBe(NEWS_FEEDS.length);
    expect(NEWS_FEEDS.every((f) => f.url.startsWith("https://"))).toBe(true);
  });
});
