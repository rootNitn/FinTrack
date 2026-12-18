import { NewsCategory } from "@prisma/client";

export interface NewsFeed {
  id: string;
  /** Publisher shown on each article. Aggregator feeds name the publisher per item instead. */
  source: string;
  url: string;
  /** Category when the headline does not clearly belong somewhere more specific (see `classifyNews`). */
  category: NewsCategory;
  /**
   * Google News search results: every item names its own publisher in `<source>`, and `<description>` only
   * lists related links, so it is not usable as a summary. Only publishers on `TRUSTED_PUBLISHERS` are kept.
   */
  aggregator?: boolean;
  /** The feed's description is not a readable summary (e.g. RBI dumps a data table into it). */
  noSummary?: boolean;
  /** Headlines matching this are skipped (e.g. individual enforcement orders in a regulator's feed). */
  excludeTitle?: RegExp;
}

const googleNews = (query: string) =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:3d`)}&hl=en-IN&gl=IN&ceid=IN:en`;

/**
 * Public RSS/Atom feeds only; each fetch is a plain GET that identifies itself in the User-Agent. Publishers
 * that block automated readers (Business Standard, Moneycontrol) are deliberately not worked around - add a
 * licensed feed for them here if one becomes available.
 */
export const NEWS_FEEDS: NewsFeed[] = [
  { id: "et-markets", source: "Economic Times", category: NewsCategory.MARKETS, url: "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms" },
  { id: "et-stocks", source: "Economic Times", category: NewsCategory.STOCKS, url: "https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms" },
  { id: "et-mf", source: "Economic Times", category: NewsCategory.MUTUAL_FUNDS, url: "https://economictimes.indiatimes.com/mf/rssfeeds/359241701.cms" },
  { id: "et-economy", source: "Economic Times", category: NewsCategory.ECONOMY, url: "https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms" },
  { id: "et-wealth", source: "Economic Times", category: NewsCategory.PERSONAL_FINANCE, url: "https://economictimes.indiatimes.com/wealth/rssfeeds/837555174.cms" },
  { id: "mint-markets", source: "Mint", category: NewsCategory.MARKETS, url: "https://www.livemint.com/rss/markets" },
  { id: "mint-money", source: "Mint", category: NewsCategory.PERSONAL_FINANCE, url: "https://www.livemint.com/rss/money" },
  { id: "mint-economy", source: "Mint", category: NewsCategory.ECONOMY, url: "https://www.livemint.com/rss/economy" },
  { id: "bl-markets", source: "BusinessLine", category: NewsCategory.MARKETS, url: "https://www.thehindubusinessline.com/markets/feeder/default.rss" },
  { id: "bl-money", source: "BusinessLine", category: NewsCategory.ECONOMY, url: "https://www.thehindubusinessline.com/money-and-banking/feeder/default.rss" },
  { id: "bl-economy", source: "BusinessLine", category: NewsCategory.ECONOMY, url: "https://www.thehindubusinessline.com/economy/feeder/default.rss" },
  { id: "rbi", source: "RBI", category: NewsCategory.ECONOMY, noSummary: true, url: "https://www.rbi.org.in/pressreleases_rss.xml" },
  // SEBI's feed is mostly individual legal orders; keep the circulars, regulations and press releases investors follow.
  { id: "sebi", source: "SEBI", category: NewsCategory.MARKETS, url: "https://www.sebi.gov.in/sebirss.xml", excludeTitle: /\b(appeal no|settlement (order|application|notice)|adjudication order|in the matter of|show cause|final order|interim order|order in (respect|the matter)|recovery certificate|attachment order)\b/i },
  { id: "gn-bonds", source: "Google News", category: NewsCategory.BONDS, aggregator: true, url: googleNews("India bond yield OR G-sec OR \"corporate bonds\" OR \"RBI bond\"") },
  { id: "gn-mf", source: "Google News", category: NewsCategory.MUTUAL_FUNDS, aggregator: true, url: googleNews("India mutual fund OR SIP OR AMFI OR NFO") },
  { id: "gn-gold", source: "Google News", category: NewsCategory.COMMODITIES, aggregator: true, url: googleNews("gold OR silver price India") },
  { id: "gn-tax", source: "Google News", category: NewsCategory.PERSONAL_FINANCE, aggregator: true, url: googleNews("India income tax OR ITR OR EPF OR PPF OR NPS") },
];

/**
 * Hosts article images may be loaded from: the publishers' own image CDNs, as seen in their feeds. Only these are
 * stored, and the same list is added to the Content-Security-Policy `img-src` (see app.ts), so a feed can never
 * make the app load pictures from an arbitrary site. When adding a feed, add its image host here too.
 */
export const NEWS_IMAGE_HOSTS: readonly string[] = ["img.etimg.com", "www.livemint.com", "bl-i.thgim.com"];

export function isAllowedImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return NEWS_IMAGE_HOSTS.some((allowed) => host === allowed);
}

/** Google News reports the same publisher under several names; map them to one display name. */
const PUBLISHER_ALIASES: Record<string, string> = {
  "the economic times": "Economic Times",
  "economictimes.indiatimes.com": "Economic Times",
  "bfsi.economictimes.indiatimes.com": "ET BFSI",
  livemint: "Mint",
  "mint": "Mint",
  "moneycontrol.com": "Moneycontrol",
  cnbctv18: "CNBC TV18",
  "cnbc-tv18": "CNBC TV18",
  "the hindu businessline": "BusinessLine",
  "business line": "BusinessLine",
  "the financial express": "Financial Express",
  financialexpress: "Financial Express",
  "the times of india": "Times of India",
  "the indian express": "Indian Express",
  "bloomberg.com": "Bloomberg",
  "the print": "ThePrint",
  "business-standard": "Business Standard",
};

export function normalizePublisher(name: string): string {
  const trimmed = name.trim().replace(/^www\./i, "");
  return PUBLISHER_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

/**
 * Publishers accepted from aggregator feeds. Google News also surfaces content farms, AI-written pages and
 * unrelated regional sites; an allow-list keeps the page to established business and financial outlets.
 */
const TRUSTED_PUBLISHERS = new Set(
  [
    "Economic Times", "ET BFSI", "Mint", "Moneycontrol", "CNBC TV18", "BusinessLine", "The Hindu", "Business Standard",
    "Financial Express", "NDTV Profit", "NDTV", "Hindustan Times", "Indian Express", "Times of India", "India Today",
    "Business Today", "Forbes India", "Fortune India", "ANI News", "Press Trust of India", "ThePrint", "Outlook Money",
    "Cafemutual", "Value Research", "BW Businessworld", "DD News", "Zee Business", "Firstpost", "News18", "Reuters",
    "Bloomberg", "Financial Times",
  ].map((name) => name.toLowerCase()),
);

export function isTrustedPublisher(name: string): boolean {
  return TRUSTED_PUBLISHERS.has(normalizePublisher(name).toLowerCase());
}
