import { logger } from "../config/logger";
import { newsService } from "../modules/news/news.service";

/** Pulls the latest headlines from the configured news feeds and prunes articles past the retention window. */
export async function runNewsRefresh() {
  const summary = await newsService.refresh();
  logger.info(summary, "News refresh job completed");
}
