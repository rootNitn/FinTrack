import ExcelJS from "exceljs";
import { itrExportService } from "./itr-export.service";
import { ItrDraft } from "./itr-filing.types";

function sampleDraft(): ItrDraft {
  return {
    financialYearCode: "2025-26",
    assessmentYear: "2026-27",
    regime: "OLD",
    recommendation: {
      form: "ITR-2",
      title: "File ITR-2",
      reasons: ["No capital gains other than LTCG u/s 112A — Short-term gains (₹50,000 in your data) must be reported in ITR-2."],
      checks: [],
    },
    summary: { totalIncome: 1300000, totalTaxLiability: 120000, taxesPaid: 100000, netPayable: 20000 },
    sections: [
      {
        code: "SCHEDULE_S",
        title: "Schedule S — Income from salary",
        description: "Enter these under Income from Salary / Pension.",
        fields: [
          { label: "Gross salary", value: 1300000, source: "derived" },
          { label: "Standard deduction", value: 50000, source: "calculation", reference: "Sec 16(ia)", note: "Fixed statutory amount." },
        ],
      },
      {
        code: "SCHEDULE_CG",
        title: "Schedule CG — Capital gains",
        fields: [{ label: "Long-term gain", value: 279500, source: "calculation", reference: "Sec 112A · 12.5%" }],
        table: {
          columns: ["Asset", "Term", "Gain / (loss) (₹)"],
          // Enough rows to force a page break in the PDF.
          rows: Array.from({ length: 120 }, (_, i) => ["Equity shares", "Long-term", 1000 + i]),
        },
      },
    ],
    checklist: [{ id: "tax-payable", status: "action", title: "Pay ₹20,000 before you submit", detail: "Pay it via e-Pay Tax → Challan 280." }],
    deadlines: { dueDate: "31 Jul 2026", belatedDeadline: "31 Dec 2026", window: "ON_TIME", message: "File by 31 Jul 2026." },
    steps: ["Log in at incometax.gov.in.", "Submit and e-verify."],
    calculationSavedAt: "2026-05-10T00:00:00.000Z",
  };
}

describe("itrExportService", () => {
  it("writes a summary sheet and one sheet per schedule, with numeric values and table rows", async () => {
    const buffer = await itrExportService.exportToExcel(sampleDraft());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);

    expect(workbook.worksheets.map((s) => s.name)).toEqual(["Summary", "SCHEDULE S", "SCHEDULE CG"]);
    const salary = workbook.getWorksheet("SCHEDULE S")!;
    expect(salary.getRow(2).getCell(2).value).toBe(1300000);
    expect(salary.getRow(3).getCell(3).value).toBe("Sec 16(ia)");
    expect(workbook.getWorksheet("SCHEDULE CG")!.rowCount).toBeGreaterThan(120);
  });

  it("renders a multi-page PDF without throwing on ₹ / arrow characters", async () => {
    const buffer = await itrExportService.exportToPdf(sampleDraft());
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(2000);
    const pageCount = (buffer.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
    expect(pageCount).toBeGreaterThan(1);
  });
});
