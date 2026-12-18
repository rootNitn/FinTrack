-- CreateEnum
CREATE TYPE "NewsCategory" AS ENUM ('MARKETS', 'STOCKS', 'MUTUAL_FUNDS', 'BONDS', 'ECONOMY', 'PERSONAL_FINANCE', 'COMMODITIES');

-- CreateTable
CREATE TABLE "news_articles" (
    "id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "source" TEXT NOT NULL,
    "category" "NewsCategory" NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "news_articles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "news_articles_url_key" ON "news_articles"("url");

-- CreateIndex
CREATE INDEX "news_articles_category_publishedAt_idx" ON "news_articles"("category", "publishedAt");

-- CreateIndex
CREATE INDEX "news_articles_publishedAt_idx" ON "news_articles"("publishedAt");
