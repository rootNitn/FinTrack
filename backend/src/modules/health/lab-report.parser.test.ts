import { extractPatientInfo, flagForValue, parseLabReportText } from "./lab-report.parser";

// Mirrors pdf-parse output for a result-first lab report: "<value> <unit> <range>\t<Name>" rows,
// multi-line ranges with the name just before "Method:", and header/footer noise on every page.
const reportText = (gender: string, age = 24) =>
  [
    ": 31/10/2026 07:37 AM\tOrder Date\tPatient Name",
    ": Dr. Example Hospital ,",
    ": Mr. Sample Patient",
    `Age / Gender : ${age}/Years/${gender}`,
    "Referred by",
    "Investigation Name Result Reference Range\tUnit",
    "SEROLOGY",
    "0.33 mg/dL <0.5\tC Reactive Protein (CRP)",
    "Method: Latex Immunoturbidometry",
    "Sample Collected Details",
    "Serum(Plain Tube) /1200364434",
    "Printed On : 01-NOV-2026 09:57:38 AM Printed By : Someone Page 1/3",
    "-- 1 of 3 --",
    "Investigation Name Result Reference Range\tUnit",
    "Haematology",
    "8.08 X10^3/\u03bcL 4-11\tTotal WBC Count",
    "Method: AUTOMATED FLOW CYTOMETRY",
    "33.10 g/dl 31.5-34.5\t(MCHC) Mean Corpuscular Haemoglobin",
    "Concentration",
    "Method: CALCULATED",
    "0.15 X10^3/\u03bcL 0.2-0.5\tAbsolute Eosinophil Count (AEC)",
    "Method: AUTOMATED FLOW CYTOMETRY",
    "Pale yellow - Straw to Yellow\tColour",
    "Method: (Manual)",
    "Negative mg/dL Negative\tUrine Glucose",
    "Method: GOD/POD",
    "1-3 /HPF 1-3\tPUS cells",
    "Method: (Microscopy)",
    "1.5 - 0.9-1.6\tA/G Ratio",
    "Method: (Calculation)",
    "Liver Function Test",
    "2.32 mIU/mL Euthyroid Adult Population:",
    "Males \u226522 years :0.40\u20134.04 mIU/L",
    "Females \u226522 years (non pregnant) :",
    "0.58\u20136.88 mIU/L",
    "Infants (0\u201323 months):0.72\u20134.40",
    "Children (2\u201312 years) : 0.45\u20134.16 mIU/L",
    "Pregnant Populations:",
    "1st Trimester :0.27\u20132.65 mIU/L",
    "Thyroid Stimulating Hormone (TSH)",
    "Method: Enhanced Chemiluminescence (ECLIA)",
    "8.02 \u03bcg/dL Infants (01\u201323 months): 6.0\u201313.2",
    "Age >20 years: 5.53-11",
    "Total Thyroxine (T4)",
    "Method: Enhanced Chemiluminescence (ECLIA)",
    "160 mg/dL Less than 200 - Desirable",
    "200 - 239 - Borderline high",
    "More than 240 - High",
    "Total Cholesterol",
    "Method: Colorimetric - Cholesterol Oxidase",
    "28 mg/dL No risk : > 60",
    "Moderate risk : 40 -60",
    "High risk : <: 40",
    "HDL - Cholesterol",
    "Method: Phosphotungstic Acid/MgCl Enzymatic",
    "103.43 mg/dL Optimal : < 100",
    "Near or above optimal : 100 to129",
    "Very High : > 190",
    "LDL Cholesterol",
    "Method: Colorimetric Method",
    "5.40 % < 5.6 % : NORMAL",
    "5.7 - 6.4 % : PREDIABETES",
    "HbA1c.",
    "Method: (HPLC)",
    "108.00 mg/dL\tEstimated Average Glucose",
    "Method: (Calculation)",
    "Sample Collected Details",
    "***END OF THE REPORT***",
  ].join("\n");

function parse(gender = "Male", age = 24) {
  const text = reportText(gender, age);
  const rows = parseLabReportText(text, extractPatientInfo(text));
  return new Map(rows.map((r) => [r.testName, r]));
}

describe("parseLabReportText — result-first layout", () => {
  it("uses real test names, never section titles, units or header fields", () => {
    const names = [...parse().keys()];
    expect(names).toEqual([
      "C Reactive Protein (CRP)",
      "Total WBC Count",
      "Mean Corpuscular Haemoglobin Concentration (MCHC)",
      "Absolute Eosinophil Count (AEC)",
      "A/G Ratio",
      "Thyroid Stimulating Hormone (TSH)",
      "Total Thyroxine (T4)",
      "Total Cholesterol",
      "HDL - Cholesterol",
      "LDL Cholesterol",
      "HbA1c",
      "Estimated Average Glucose",
    ]);
  });

  it("pairs each name with its own value, unit and single-line range", () => {
    const rows = parse();
    expect(rows.get("Total WBC Count")).toMatchObject({ value: 8.08, unit: "X10^3/\u00b5L", referenceLow: 4, referenceHigh: 11 });
    expect(rows.get("A/G Ratio")).toMatchObject({ value: 1.5, referenceLow: 0.9, referenceHigh: 1.6 });
    expect(rows.get("Estimated Average Glucose")).toMatchObject({ value: 108, unit: "mg/dL" });
    expect(rows.get("Estimated Average Glucose")?.referenceLow).toBeUndefined();
  });

  it("derives the applicable bound from multi-line risk-band legends", () => {
    const rows = parse();
    expect(rows.get("Total Cholesterol")).toMatchObject({ value: 160, referenceHigh: 200 });
    expect(rows.get("HDL - Cholesterol")).toMatchObject({ value: 28, referenceLow: 60 });
    expect(rows.get("LDL Cholesterol")).toMatchObject({ value: 103.43, referenceHigh: 100 });
    expect(rows.get("HbA1c")).toMatchObject({ value: 5.4, unit: "%", referenceHigh: 5.6 });
  });

  it("flags values the way the report does", () => {
    const rows = parse();
    const flag = (name: string) => {
      const r = rows.get(name)!;
      return flagForValue(r.value, r.referenceLow, r.referenceHigh);
    };
    expect(flag("HDL - Cholesterol")).toBe("LOW");
    expect(flag("LDL Cholesterol")).toBe("HIGH");
    expect(flag("Absolute Eosinophil Count (AEC)")).toBe("LOW");
    expect(flag("Total Cholesterol")).toBe("NORMAL");
  });

  it("selects the age/sex-banded thyroid range that matches the patient", () => {
    const male = parse("Male", 24);
    expect(male.get("Thyroid Stimulating Hormone (TSH)")).toMatchObject({ referenceLow: 0.4, referenceHigh: 4.04 });
    expect(male.get("Total Thyroxine (T4)")).toMatchObject({ referenceLow: 5.53, referenceHigh: 11 });

    const female = parse("Female", 30);
    expect(female.get("Thyroid Stimulating Hormone (TSH)")).toMatchObject({ referenceLow: 0.58, referenceHigh: 6.88 });

    const child = parse("Male", 8);
    expect(child.get("Thyroid Stimulating Hormone (TSH)")).toMatchObject({ referenceLow: 0.45, referenceHigh: 4.16 });
  });

  it("extracts patient name, age and gender from the header", () => {
    expect(extractPatientInfo(reportText("Male"))).toEqual({ name: "Mr. Sample Patient", age: "24 Years", gender: "Male" });
  });
});
