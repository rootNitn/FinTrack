import { NewsCategory } from "@prisma/client";
import { XMLParser } from "fast-xml-parser";
import { isAllowedImageHost, isTrustedPublisher, normalizePublisher, type NewsFeed } from "./news.feeds";

export interface ParsedNewsItem {
  url: string;
  title: string;
  summary: string | null;
  source: string;
  category: NewsCategory;
  publishedAt: Date;
  imageUrl: string | null;
}

export const MAX_TITLE_LENGTH = 300;
export const MAX_SUMMARY_LENGTH = 280;
const MAX_URL_LENGTH = 2000;
const MAX_ITEMS_PER_FEED = 50;
const FUTURE_TOLERANCE_MS = 60 * 60 * 1000;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  // Keep numeric-looking titles ("2026", "52") as text instead of turning them into numbers.
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
  ndash: "–", mdash: "—", hellip: "…", rupee: "₹", pound: "£", euro: "€",
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Plain text from an RSS text node: strips markup, decodes entities (twice - feeds often double-encode) and collapses whitespace. */
export function cleanText(value: string | null | undefined, max: number): string {
  if (!value) return "";
  // Only real tags (`<p>`, `</a>`, `<br/>`) - a bare "<" in a headline such as "Nifty <24000" must survive.
  const withoutTags = (input: string) =>
    input.replace(/<!--[\s\S]*?-->/g, " ").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<\/?[a-z][^>]*>/gi, " ");
  const text = withoutTags(decodeEntities(withoutTags(value)));
  return truncate(decodeEntities(text).replace(/\s+/g, " ").trim(), max);
}

const TRACKING_PARAMS = /^(utm_.+|fbclid|gclid|mc_cid|mc_eid|from|ref|cmpid|ocid|spm)$/i;

/** Normalised http(s) link used as the article's identity, or null if it is not a usable web link. */
export function canonicalUrl(raw: string | null | undefined): string | null {
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
  const out = url.toString();
  return out.length > MAX_URL_LENGTH ? null : out;
}

/** Parses RSS and Atom dates; also accepts SEBI's date-only "09 Dec, 2026 +0530". Returns null when the value is unusable. */
export function parseNewsDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const value = raw.trim();
  const direct = Date.parse(value);
  if (!Number.isNaN(direct)) return new Date(direct);
  // V8 rejects a UTC offset without a time of day, so a date-only value with an offset gets midnight.
  const normalised = value.replace(/,/g, "").replace(/^(\d{1,2} [A-Za-z]{3,9} \d{4})(?= [+-]\d{4}$)/, "$1 00:00");
  const ms = Date.parse(normalised);
  return Number.isNaN(ms) ? null : new Date(ms);
}

type XmlNode = string | number | { "#text"?: string | number; [key: string]: unknown } | XmlNode[] | null | undefined;

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(node: XmlNode): string {
  if (node === undefined || node === null) return "";
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (Array.isArray(node)) return text(node[0]);
  return text(node["#text"] as XmlNode);
}

/** `<link>` is text in RSS but an `href` attribute (often several, with `rel`) in Atom. */
function linkOf(item: Record<string, XmlNode>): string {
  const link = item.link;
  const candidates = asArray(link as XmlNode | XmlNode[]);
  for (const candidate of candidates) {
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      const rel = (candidate as Record<string, unknown>)["@_rel"];
      const href = (candidate as Record<string, unknown>)["@_href"];
      if (typeof href === "string" && (!rel || rel === "alternate")) return href;
    }
  }
  const plain = candidates.map(text).find((value) => value.trim());
  if (plain) return plain;
  const guid = item.guid;
  const permalink = guid && typeof guid === "object" && !Array.isArray(guid) ? (guid as Record<string, unknown>)["@_isPermaLink"] : undefined;
  return permalink === "false" ? "" : text(guid);
}

/** An https image URL on an allow-listed publisher CDN (http is upgraded), or null. */
export function safeImageUrl(raw: string | null | undefined): string | null {
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!isAllowedImageHost(url.hostname) || url.username || url.password) return null;
  url.protocol = "https:";
  url.port = "";
  url.hash = "";
  return url.toString();
}

/**
 * The article's picture. Feeds put it in `<media:content>`, `<media:thumbnail>` or an image `<enclosure>`;
 * entries that declare themselves as something other than an image (a video, a podcast) are skipped.
 */
export function imageOf(item: Record<string, XmlNode>): string | null {
  const candidates = [...asArray(item["media:content"]), ...asArray(item["media:thumbnail"]), ...asArray(item.enclosure)];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
    const attrs = candidate as Record<string, unknown>;
    const medium = typeof attrs["@_medium"] === "string" ? attrs["@_medium"].toLowerCase() : "";
    const type = typeof attrs["@_type"] === "string" ? attrs["@_type"].toLowerCase() : "";
    if ((medium && medium !== "image") || (type && !type.startsWith("image/"))) continue;
    const image = safeImageUrl(typeof attrs["@_url"] === "string" ? attrs["@_url"] : null);
    if (image) return image;
  }
  return null;
}

/** Google News appends " - Publisher" to every headline, under whichever name it used; the publisher is shown separately. */
function stripPublisherSuffix(title: string, ...publishers: string[]): string {
  let result = title;
  for (const publisher of publishers) {
    const suffix = ` - ${publisher}`;
    if (publisher && result.toLowerCase().endsWith(suffix.toLowerCase())) result = result.slice(0, -suffix.length).trimEnd();
  }
  return result;
}

const GENERIC_CATEGORIES = new Set<NewsCategory>([NewsCategory.MARKETS, NewsCategory.ECONOMY, NewsCategory.PERSONAL_FINANCE]);

const RULES: Array<{ category: NewsCategory; pattern: RegExp; onlyFrom?: NewsCategory[] }> = [
  { category: NewsCategory.BONDS, pattern: /\b(g-?secs?|gilts?|t-bills?|treasury (bills?|bonds?|yields?)|debentures?|bonds?|bond (yields?|market)|government securit(y|ies)|sovereign (bonds?|yields?))\b/i },
  { category: NewsCategory.MUTUAL_FUNDS, pattern: /\b(mutual funds?|sips?|nfos?|amfi|elss|index funds?|etfs?|fund house|amcs?|fund of funds?|(debt|equity|hybrid|liquid|flexi[- ]?cap|large[- ]?cap|mid[- ]?cap|small[- ]?cap|multi[- ]?cap|balanced|arbitrage|sectoral|thematic) funds?)\b|\bnav\b/i },
  { category: NewsCategory.COMMODITIES, pattern: /\b(gold|silver|crude oil|brent|commodit(y|ies)|mcx)\b/i },
  {
    category: NewsCategory.PERSONAL_FINANCE,
    pattern: /\b(income[- ]tax|itr|epf|epfo|ppf|nps|fixed deposits?|fd rates?|home loans?|credit cards?|insurance|savings accounts?|tax[- ]saving|tds)\b/i,
    onlyFrom: [NewsCategory.MARKETS, NewsCategory.ECONOMY],
  },
  // Market wraps stay in MARKETS, even though they mention "stocks" ("Sensex, Nifty fall as IT stocks drag").
  {
    category: NewsCategory.MARKETS,
    pattern: /\b(sensex|nifty|bank nifty|gift nifty|stock market|share market|market (live|today|wrap|outlook|update)|closing bell|opening bell|fiis?|fpis?|dii|d-street|dalal street)\b/i,
    onlyFrom: [NewsCategory.MARKETS],
  },
  // What is left in the markets feeds is mostly news about one company's shares.
  {
    category: NewsCategory.STOCKS,
    pattern: /\b(share price|shares?|stocks?|ipo|target price|q[1-4]( ?fy\d+)? (results?|earnings|profit)|dividend|stock split|bonus issue|multibagger|brokerage)\b/i,
    onlyFrom: [NewsCategory.MARKETS],
  },
];

/**
 * Picks the most useful category. A feed's own category is kept when it is already specific (stocks, mutual
 * funds, bonds, commodities); headlines from general feeds are moved when they clearly are about bonds, mutual
 * funds, commodities or personal finance, so each tab reads as a coherent topic.
 */
export function classifyNews(title: string, summary: string | null, feedCategory: NewsCategory): NewsCategory {
  if (!GENERIC_CATEGORIES.has(feedCategory)) return feedCategory;
  const haystack = `${title} ${summary ?? ""}`;
  for (const rule of RULES) {
    if (rule.onlyFrom && !rule.onlyFrom.includes(feedCategory)) continue;
    if (rule.pattern.test(haystack)) return rule.category;
  }
  return feedCategory;
}

/** Specific topics beat general ones when the same article arrives from several feeds. */
const CATEGORY_RANK: Record<NewsCategory, number> = {
  [NewsCategory.STOCKS]: 2,
  [NewsCategory.MUTUAL_FUNDS]: 2,
  [NewsCategory.BONDS]: 2,
  [NewsCategory.COMMODITIES]: 2,
  [NewsCategory.PERSONAL_FINANCE]: 1,
  [NewsCategory.MARKETS]: 0,
  [NewsCategory.ECONOMY]: 0,
};

export function pickMoreSpecific(a: ParsedNewsItem, b: ParsedNewsItem): ParsedNewsItem {
  return CATEGORY_RANK[b.category] > CATEGORY_RANK[a.category] ? b : a;
}

/** Merges the same article seen in two feeds: the more specific category wins, and a picture from either is kept. */
export function mergeNewsItems(a: ParsedNewsItem, b: ParsedNewsItem): ParsedNewsItem {
  const winner = pickMoreSpecific(a, b);
  const imageUrl = winner.imageUrl ?? a.imageUrl ?? b.imageUrl;
  return imageUrl === winner.imageUrl ? winner : { ...winner, imageUrl };
}

/**
 * Parses one RSS 2.0 or Atom document into normalised items. Malformed items are skipped rather than failing
 * the feed; items older than `oldestAllowed` are dropped and future dates are clamped to `now`.
 */
export function parseFeed(xml: string, feed: NewsFeed, now: Date, oldestAllowed: Date): ParsedNewsItem[] {
  const doc = parser.parse(xml) as Record<string, Record<string, unknown>>;
  const channel = doc.rss?.channel as Record<string, XmlNode> | undefined;
  const rawItems = asArray((channel?.item ?? (doc.feed as Record<string, XmlNode> | undefined)?.entry) as Record<string, XmlNode> | Record<string, XmlNode>[] | undefined);

  const items: ParsedNewsItem[] = [];
  for (const raw of rawItems.slice(0, MAX_ITEMS_PER_FEED)) {
    const url = canonicalUrl(linkOf(raw));
    const reportedPublisher = feed.aggregator ? cleanText(text(raw.source as XmlNode), 80) : feed.source;
    const publisher = feed.aggregator ? normalizePublisher(reportedPublisher) : feed.source;
    if (feed.aggregator && !isTrustedPublisher(publisher)) continue;
    const title = stripPublisherSuffix(cleanText(text(raw.title as XmlNode), MAX_TITLE_LENGTH), reportedPublisher, publisher);
    if (!url || !title) continue;
    if (feed.excludeTitle?.test(title)) continue;

    const published = parseNewsDate(text((raw.pubDate ?? raw.published ?? raw.updated ?? raw["dc:date"]) as XmlNode));
    if (!published) continue;
    const publishedAt = published.getTime() > now.getTime() + FUTURE_TOLERANCE_MS ? now : published;
    if (publishedAt < oldestAllowed) continue;

    const summaryText = feed.aggregator || feed.noSummary ? "" : cleanText(text((raw.description ?? raw.summary ?? raw["content:encoded"]) as XmlNode), MAX_SUMMARY_LENGTH);
    // Many feeds repeat the headline as the description; showing it twice adds nothing.
    const summary = summaryText && summaryText.toLowerCase() !== title.toLowerCase() ? summaryText : null;

    items.push({
      url,
      title,
      summary,
      source: publisher || feed.source,
      category: classifyNews(title, summary, feed.category),
      publishedAt,
      imageUrl: feed.aggregator ? null : imageOf(raw),
    });
  }
  return items;
}
