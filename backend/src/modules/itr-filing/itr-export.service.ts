import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { ITR_FORM_NAMES, ItrDraft, ItrSection } from "./itr-filing.types";

const PAGE_LEFT = 40;
const PAGE_WIDTH = 515;
const PAGE_BOTTOM = 770;

const SOURCE_LABELS: Record<string, string> = {
  calculation: "Saved calculation",
  form16: "Form 16",
  form26as: "Form 26AS",
  ais: "AIS",
  "capital-gains": "Capital gains",
  profile: "Profile",
  derived: "Computed",
  manual: "Enter manually",
};

function formatValue(value: number | string): string {
  return typeof value === "number" ? value.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : value;
}

/** PDFKit's built-in Helvetica has no ₹ or → glyphs, so substitute ASCII equivalents (same
 * approach as the other tax PDF exports). */
function pdfSafe(text: string): string {
  return text.replace(/₹\s?(?=\d)/g, "Rs. ").replace(/₹/g, "Rs.").replace(/→/g, ">");
}

function formLabel(draft: ItrDraft): string {
  return ITR_FORM_NAMES[draft.recommendation.form];
}

function summaryRows(draft: ItrDraft): Array<[string, string | number]> {
  const { summary } = draft;
  return [
    ["Assessment year", draft.assessmentYear],
    ["Financial year", draft.financialYearCode],
    ["Recommended form", formLabel(draft)],
    ["Tax regime", draft.regime === "NEW" ? "New regime" : "Old regime"],
    ["Total income (₹)", summary.totalIncome],
    ["Total tax liability (₹)", summary.totalTaxLiability],
    ["Taxes paid (₹)", summary.taxesPaid],
    [summary.netPayable >= 0 ? "Net tax payable (₹)" : "Refund due (₹)", Math.abs(summary.netPayable)],
  ];
}

function addSectionSheet(workbook: ExcelJS.Workbook, section: ItrSection): void {
  const sheet = workbook.addWorksheet(section.code.replace(/_/g, " ").slice(0, 31));
  sheet.columns = [
    { header: "Field", key: "label", width: 56 },
    { header: "Value", key: "value", width: 30 },
    { header: "Reference", key: "reference", width: 24 },
    { header: "Source", key: "source", width: 18 },
    { header: "Note", key: "note", width: 70 },
  ];
  sheet.getRow(1).font = { bold: true };

  for (const f of section.fields) {
    const row = sheet.addRow({
      label: f.label,
      value: f.value,
      reference: f.reference ?? "",
      source: SOURCE_LABELS[f.source] ?? f.source,
      note: f.note ?? "",
    });
    if (typeof f.value === "number") row.getCell("value").numFmt = "#,##0.00";
  }

  if (section.table) {
    sheet.addRow([]);
    const header = sheet.addRow(section.table.columns);
    header.font = { bold: true };
    for (const cells of section.table.rows) sheet.addRow(cells);
  }
}

function ensureSpace(doc: PDFKit.PDFDocument, height: number): void {
  if (doc.y + height > PAGE_BOTTOM) doc.addPage();
}

function writeFieldRow(doc: PDFKit.PDFDocument, label: string, value: string, reference: string, note?: string): void {
  const labelWidth = 270;
  const valueWidth = 105;
  const referenceWidth = 120;
  doc.font("Helvetica").fontSize(9);
  const labelHeight = doc.heightOfString(label, { width: labelWidth });
  const valueHeight = doc.heightOfString(value, { width: valueWidth });
  doc.fontSize(7.5);
  const noteHeight = note ? doc.heightOfString(note, { width: labelWidth }) : 0;
  ensureSpace(doc, Math.max(labelHeight, valueHeight) + noteHeight + 6);

  const y = doc.y;
  doc.font("Helvetica").fontSize(9).fillColor("#000").text(label, PAGE_LEFT, y, { width: labelWidth });
  doc.font("Helvetica-Bold").text(value, PAGE_LEFT + labelWidth + 5, y, { width: valueWidth, align: "right" });
  doc.font("Helvetica").fontSize(7.5).fillColor("#666").text(reference, PAGE_LEFT + labelWidth + valueWidth + 15, y, { width: referenceWidth });
  doc.y = y + Math.max(labelHeight, valueHeight);
  if (note) {
    doc.fontSize(7.5).fillColor("#666").text(note, PAGE_LEFT, doc.y, { width: labelWidth });
  }
  doc.fillColor("#000");
  doc.y += 3;
}

function writeTable(doc: PDFKit.PDFDocument, columns: string[], rows: Array<Array<string | number>>): void {
  const colWidth = PAGE_WIDTH / columns.length;
  const writeRow = (cells: string[], bold: boolean) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(7.5);
    const height = Math.max(...cells.map((c) => doc.heightOfString(c, { width: colWidth - 4 })));
    ensureSpace(doc, height + 4);
    const y = doc.y;
    cells.forEach((c, i) => doc.text(c, PAGE_LEFT + i * colWidth, y, { width: colWidth - 4 }));
    doc.y = y + height + 2;
  };
  writeRow(columns.map(pdfSafe), true);
  for (const row of rows) writeRow(row.map((c) => pdfSafe(formatValue(c))), false);
  doc.moveDown(0.3);
}

export const itrExportService = {
  async exportToExcel(draft: ItrDraft): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();

    const summary = workbook.addWorksheet("Summary");
    summary.columns = [
      { header: "Item", key: "item", width: 40 },
      { header: "Value", key: "value", width: 60 },
    ];
    summary.getRow(1).font = { bold: true };
    for (const [item, value] of summaryRows(draft)) summary.addRow({ item, value });
    if (draft.deadlines) summary.addRow({ item: "Filing deadline", value: draft.deadlines.message });

    summary.addRow([]);
    summary.addRow({ item: "Why this form" }).font = { bold: true };
    for (const reason of draft.recommendation.reasons) summary.addRow({ item: reason });

    summary.addRow([]);
    summary.addRow({ item: "Checklist before filing" }).font = { bold: true };
    for (const c of draft.checklist) summary.addRow({ item: `[${c.status.toUpperCase()}] ${c.title}`, value: c.detail });

    summary.addRow([]);
    summary.addRow({ item: "Steps to file on the e-filing portal" }).font = { bold: true };
    draft.steps.forEach((step, i) => summary.addRow({ item: `${i + 1}. ${step}` }));

    for (const section of draft.sections) addSectionSheet(workbook, section);

    return Buffer.from(await workbook.xlsx.writeBuffer());
  },

  async exportToPdf(draft: ItrDraft): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: "A4" });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      doc.font("Helvetica-Bold").fontSize(16).text(`ITR filing data pack - AY ${draft.assessmentYear}`, { align: "center" });
      doc.font("Helvetica").fontSize(9).fillColor("#666").text(`${formLabel(draft)} | ${draft.regime === "NEW" ? "New" : "Old"} tax regime`, { align: "center" });
      doc.fillColor("#000").moveDown();

      for (const [label, value] of summaryRows(draft)) writeFieldRow(doc, pdfSafe(label), pdfSafe(formatValue(value)), "");
      if (draft.deadlines) {
        doc.moveDown(0.3).font("Helvetica").fontSize(8.5).text(pdfSafe(draft.deadlines.message), PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
      }

      doc.moveDown().font("Helvetica-Bold").fontSize(11).text("Why this form");
      doc.font("Helvetica").fontSize(8.5);
      for (const reason of draft.recommendation.reasons) doc.text(pdfSafe(`- ${reason}`), PAGE_LEFT, doc.y, { width: PAGE_WIDTH });

      doc.moveDown().font("Helvetica-Bold").fontSize(11).text("Checklist before filing");
      doc.font("Helvetica").fontSize(8.5);
      for (const c of draft.checklist) {
        ensureSpace(doc, 24);
        doc.text(pdfSafe(`[${c.status.toUpperCase()}] ${c.title}: ${c.detail}`), PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
      }

      for (const section of draft.sections) {
        ensureSpace(doc, 70);
        doc.moveDown().font("Helvetica-Bold").fontSize(11).fillColor("#000").text(pdfSafe(section.title), PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
        if (section.description) {
          doc.font("Helvetica").fontSize(8).fillColor("#666").text(pdfSafe(section.description), PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
          doc.fillColor("#000");
        }
        doc.moveDown(0.3);
        for (const f of section.fields) {
          writeFieldRow(doc, pdfSafe(f.label), pdfSafe(formatValue(f.value)), pdfSafe(f.reference ?? ""), f.note ? pdfSafe(f.note) : undefined);
        }
        if (section.table) {
          doc.moveDown(0.3);
          writeTable(doc, section.table.columns, section.table.rows);
        }
      }

      ensureSpace(doc, 120);
      doc.moveDown().font("Helvetica-Bold").fontSize(11).text("Steps to file on the e-filing portal");
      doc.font("Helvetica").fontSize(8.5);
      draft.steps.forEach((step, i) => doc.text(pdfSafe(`${i + 1}. ${step}`), PAGE_LEFT, doc.y, { width: PAGE_WIDTH }));

      doc.moveDown().fontSize(7.5).fillColor("#666").text(
        "This pack is generated from the data in your account for reference. It is not a filed return — verify every figure against Form 16, Form 26AS and AIS on the Income Tax portal before submitting.",
        PAGE_LEFT,
        doc.y,
        { width: PAGE_WIDTH }
      );

      doc.end();
    });
  },
};
