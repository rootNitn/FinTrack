import { Response } from "express";
import { itrFilingService } from "./itr-filing.service";
import { itrExportService } from "./itr-export.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/api-response";
import { AuthenticatedRequest } from "../../middleware/auth";
import { AppError } from "../../utils/app-error";
import { itrPrefillQuerySchema } from "./itr-filing.dto";

function requireUserId(req: AuthenticatedRequest): string {
  if (!req.user?.sub) throw AppError.unauthorized();
  return req.user.sub;
}

export const itrFilingController = {
  prefill: asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { financialYearCode } = itrPrefillQuerySchema.parse(req.query);
    sendSuccess(res, await itrFilingService.prefill(requireUserId(req), financialYearCode));
  }),
  draft: asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    sendSuccess(res, await itrFilingService.buildDraft(requireUserId(req), req.body));
  }),
  exportExcel: asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const draft = await itrFilingService.buildDraft(requireUserId(req), req.body);
    const buffer = await itrExportService.exportToExcel(draft);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename=itr-data-${draft.financialYearCode}.xlsx`);
    res.send(buffer);
  }),
  exportPdf: asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const draft = await itrFilingService.buildDraft(requireUserId(req), req.body);
    const buffer = await itrExportService.exportToPdf(draft);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=itr-data-${draft.financialYearCode}.pdf`);
    res.send(buffer);
  }),
};
