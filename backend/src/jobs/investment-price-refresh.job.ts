import { logger } from "../config/logger";
import { investmentPriceRefreshService } from "../modules/investments/investment-price-refresh.service";
import { batchResult, trackJob } from "./job-status";

/** Refreshes live currentNav/currentValue for every user's Stock/Mutual Fund holdings that have units recorded. */
export async function runInvestmentPriceRefresh() {
  await trackJob("investmentPrices", () => investmentPriceRefreshService.refreshPricesForAllUsers(),
    ({ updated, failed }) => batchResult(updated + failed, failed));
  logger.info("Investment price refresh job completed");
}
