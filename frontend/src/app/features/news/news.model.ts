export type NewsCategory = 'MARKETS' | 'STOCKS' | 'MUTUAL_FUNDS' | 'BONDS' | 'ECONOMY' | 'PERSONAL_FINANCE' | 'COMMODITIES';

export interface NewsArticle {
  id: string;
  url: string;
  title: string;
  summary: string | null;
  source: string;
  category: NewsCategory;
  publishedAt: string;
  /** Picture supplied by the publisher's feed; absent for feeds that do not carry one. */
  imageUrl: string | null;
}

export interface NewsListResult {
  items: NewsArticle[];
  lastUpdatedAt: string | null;
  page: number;
  totalPages: number;
  total: number;
}

export interface NewsCategoryOption {
  /** `null` means every category. */
  value: NewsCategory | null;
  label: string;
  icon: string;
}

export const NEWS_CATEGORIES: readonly NewsCategoryOption[] = [
  { value: null, label: 'All', icon: 'newspaper' },
  { value: 'MARKETS', label: 'Markets', icon: 'show_chart' },
  { value: 'STOCKS', label: 'Stocks', icon: 'trending_up' },
  { value: 'MUTUAL_FUNDS', label: 'Mutual funds', icon: 'donut_small' },
  { value: 'BONDS', label: 'Bonds', icon: 'account_balance' },
  { value: 'ECONOMY', label: 'Economy', icon: 'public' },
  { value: 'PERSONAL_FINANCE', label: 'Personal finance', icon: 'savings' },
  { value: 'COMMODITIES', label: 'Gold & commodities', icon: 'toll' },
];

export const NEWS_CATEGORY_LABELS: Record<NewsCategory, string> = {
  MARKETS: 'Markets',
  STOCKS: 'Stocks',
  MUTUAL_FUNDS: 'Mutual funds',
  BONDS: 'Bonds',
  ECONOMY: 'Economy',
  PERSONAL_FINANCE: 'Personal finance',
  COMMODITIES: 'Gold & commodities',
};

/** What a story card shows when it has no picture (or the picture fails to load): a topic-coloured tile with the topic's icon. */
export const NEWS_CATEGORY_STYLES: Record<NewsCategory, { gradient: string; icon: string }> = {
  MARKETS: { gradient: 'from-indigo-500 to-blue-700', icon: 'show_chart' },
  STOCKS: { gradient: 'from-emerald-500 to-teal-700', icon: 'trending_up' },
  MUTUAL_FUNDS: { gradient: 'from-violet-500 to-purple-700', icon: 'donut_small' },
  BONDS: { gradient: 'from-amber-500 to-orange-700', icon: 'account_balance' },
  ECONOMY: { gradient: 'from-sky-500 to-cyan-700', icon: 'public' },
  PERSONAL_FINANCE: { gradient: 'from-rose-500 to-pink-700', icon: 'savings' },
  COMMODITIES: { gradient: 'from-yellow-500 to-amber-700', icon: 'toll' },
};
