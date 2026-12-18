/**
 * Parser for "result-first" lab report layouts (e.g. Kauvery / MediWare-style PDFs) whose table
 * header reads "Investigation Name  Result  Reference Range  Unit". pdf-parse emits each row
 * value-first, with the test name LAST:
 *
 *   "16.20 g/dl 13.0-17.0<TAB>Haemoglobin"            (single-line range, name after the tab)
 *   "Method: (Non cyanide - sodium lauryl sulfate)"   (always closes the row)
 *
 * or, when the reference range spans several lines (lipids, thyroid, glucose), the name moves to
 * the line just before "Method:":
 *
 *   "160 mg/dL Less than 200 - Desirable"
 *   "200 - 239 - Borderline high"
 *   "Total Cholesterol"
 *   "Method: Colorimetric - Cholesterol Oxidase"
 *
 * The name-first heuristics in lab-report.parser.ts mis-pair these rows (section titles, units and
 * header fields end up as "test names"), so this layout gets its own block-based parser. Only
 * numeric results are returned — qualitative ones ("Negative", "Nil", "1-3 /HPF") cannot be stored.
 */
import type { ParsedLabResult, PatientInfo } from "./lab-report.parser";

export const RESULT_FIRST_HEADER = /investigation name\s+result\s+reference range/i;

const MAX_BLOCK_LINES = 24;
const MAX_NAME_LENGTH = 120;

const METHOD_LINE = /^method\s*:/i;
const BLOCK_BREAK =
  /^(?:sample collected details|printed on\b|approved by|validated by|reg\.? no\b|--\s*\d+\s+of\s+\d+\s*--|investigation name\b|\*{3})/i;
const VALUE_FIRST = /^(-?\d+(?:\.\d+)?)(?=\s|$)\s*(.*)$/;
const NAME_START = /^[A-Za-z(]/;
// A "name" that actually contains range/legend syntax is a range line, not a test name.
const LOOKS_LIKE_RANGE = /[<>\u2264\u2265]|\d\s*[-\u2013]\s*\d|:\s*\d/;

// First token after the value, when it is a unit rather than part of the reference-range text.
const UNIT_TOKEN =
  /^(?:%|\/[A-Za-z0-9]+|[xX]?10\^\d+\/[A-Za-z\u00b5\u03bc]+|[A-Za-z\u00b5\u03bc]+(?:\/[A-Za-z0-9\u00b5\u03bc^]+)+|fl|fL|pg|mg|g|kg|ng|iu|IU|u|U|mEq|mmol|cells)$/;

const NUMBER = String.raw`\d+(?:\.\d+)?`;
const RANGE_BOUNDS = new RegExp(`(${NUMBER})\\s*-\\s*(${NUMBER})`);
const UPPER_BOUND = new RegExp(`<=?\\s*:?\\s*(${NUMBER})`);
const LOWER_BOUND = new RegExp(`>=?\\s*:?\\s*(${NUMBER})`);

const AGE_RANGE = new RegExp(`\\(?\\s*(${NUMBER})\\s*-\\s*(${NUMBER})\\s*(years?|yrs?|months?|mos?)\\b\\s*\\)?`, "i");
const AGE_BOUND_WITH_PREFIX = new RegExp(`\\bage\\s*(>=|<=|>|<)\\s*(${NUMBER})(?:\\s*(years?|yrs?|months?|mos?)\\b)?`, "i");
const AGE_BOUND_WITH_UNIT = new RegExp(`(>=|<=|>|<)\\s*(${NUMBER})\\s*(years?|yrs?|months?|mos?)\\b`, "i");

interface RangeCandidate {
  low?: number;
  high?: number;
  sex?: "male" | "female";
  ageMin?: number;
  ageMax?: number;
}

function normalizeRangeText(text: string): string {
  return text
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/[\u2012\u2013\u2014\u2212]/g, "-")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/\b(?:less than|lesser than|below|up to|upto|under)\b/gi, "<")
    .replace(/\b(?:more than|greater than|above|over)\b/gi, ">")
    .replace(/(\d)\s+to\s*(\d)/gi, "$1-$2");
}

function extractBounds(text: string): { low?: number; high?: number } | null {
  const candidates: { index: number; low?: number; high?: number }[] = [];

  const range = RANGE_BOUNDS.exec(text);
  if (range) candidates.push({ index: range.index, low: Number(range[1]), high: Number(range[2]) });
  const upper = UPPER_BOUND.exec(text);
  if (upper) candidates.push({ index: upper.index, high: Number(upper[1]) });
  const lower = LOWER_BOUND.exec(text);
  if (lower) candidates.push({ index: lower.index, low: Number(lower[1]) });

  if (!candidates.length) return null;
  // The leftmost expression is the primary one; later lines/phrases are risk-band legends.
  const first = candidates.sort((a, b) => a.index - b.index)[0];
  if (first.low != null && first.high != null && first.low > first.high) return null;
  return { low: first.low, high: first.high };
}

function toYears(amount: number, unit?: string): number {
  return unit && /^(months?|mos?)$/i.test(unit) ? amount / 12 : amount;
}

function parseCandidate(line: string): RangeCandidate | null {
  let text = normalizeRangeText(line.replace(/\bnon[\s-]*pregnant\b/gi, " "));
  if (/\bpregnan|\btrimester\b/i.test(text)) return null;

  const candidate: RangeCandidate = {};

  const hasMale = /\b(?:males?|men|boys?)\b/i.test(text);
  const hasFemale = /\b(?:females?|women|girls?)\b/i.test(text);
  if (hasMale && hasFemale) return null;
  if (hasMale) candidate.sex = "male";
  if (hasFemale) candidate.sex = "female";
  text = text.replace(/\b(?:males?|men|boys?|females?|women|girls?)\b/gi, " ");

  const ageRange = AGE_RANGE.exec(text);
  const ageBound = ageRange ? null : (AGE_BOUND_WITH_PREFIX.exec(text) ?? AGE_BOUND_WITH_UNIT.exec(text));
  if (ageRange) {
    candidate.ageMin = toYears(Number(ageRange[1]), ageRange[3]);
    candidate.ageMax = toYears(Number(ageRange[2]), ageRange[3]);
    text = text.replace(ageRange[0], " ");
  } else if (ageBound) {
    const amount = toYears(Number(ageBound[2]), ageBound[3]);
    // Patient ages are whole years, so an epsilon turns ">"/"<" into strict comparisons.
    if (ageBound[1].startsWith(">")) candidate.ageMin = ageBound[1] === ">=" ? amount : amount + 1e-9;
    else candidate.ageMax = ageBound[1] === "<=" ? amount : amount - 1e-9;
    text = text.replace(ageBound[0], " ");
  }

  const bounds = extractBounds(text);
  if (!bounds) return null;
  return { ...candidate, ...bounds };
}

function parseAgeYears(age?: string): number | undefined {
  const match = age?.match(/(\d+(?:\.\d+)?)/);
  if (!match) return undefined;
  return /month/i.test(age ?? "") ? Number(match[1]) / 12 : Number(match[1]);
}

function isQualified(c: RangeCandidate): boolean {
  return c.sex != null || c.ageMin != null || c.ageMax != null;
}

function matchesPatient(c: RangeCandidate, patient: PatientInfo): boolean {
  if (c.sex && c.sex !== patient.gender?.toLowerCase()) return false;
  if (c.ageMin != null || c.ageMax != null) {
    const age = parseAgeYears(patient.age);
    if (age == null) return false;
    if (c.ageMin != null && age < c.ageMin) return false;
    if (c.ageMax != null && age > c.ageMax) return false;
  }
  return true;
}

/**
 * Picks the reference range that applies to this patient. Age/sex-banded lines (thyroid panels,
 * "Males: ... Females: ...") are matched against the patient; otherwise the first numeric line
 * wins, since risk-band legends ("Less than 200 - Desirable / 200-239 - Borderline ...") list the
 * desirable band first.
 */
function pickReference(rangeLines: string[], patient: PatientInfo): { low?: number; high?: number } {
  // "Females >=22 years (non pregnant) :" and its numbers are sometimes split across two lines.
  const merged: string[] = [];
  for (let k = 0; k < rangeLines.length; k++) {
    let line = rangeLines[k];
    while (/:\s*$/.test(line) && k + 1 < rangeLines.length && /^[\d<>\u2264\u2265]/.test(rangeLines[k + 1])) {
      line += ` ${rangeLines[++k]}`;
    }
    merged.push(line);
  }

  const candidates = merged.map(parseCandidate).filter((c): c is RangeCandidate => c !== null);

  let best: RangeCandidate | undefined;
  let bestScore = 0;
  for (const c of candidates) {
    if (!isQualified(c) || !matchesPatient(c, patient)) continue;
    const score = (c.sex ? 1 : 0) + (c.ageMin != null || c.ageMax != null ? 1 : 0);
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  const chosen = best ?? candidates.find((c) => !isQualified(c));
  return { low: chosen?.low, high: chosen?.high };
}

function extractUnit(rest: string): { unit?: string; remainder: string } {
  const trimmed = rest.trim();
  const [first, ...others] = trimmed.split(/\s+/);
  if (first && UNIT_TOKEN.test(first)) {
    return { unit: first.replace(/\u03bc/g, "\u00b5"), remainder: others.join(" ") };
  }
  return { remainder: trimmed };
}

function tidyName(raw: string): string {
  let name = raw
    .replace(/\s+/g, " ")
    .replace(/^[\s:.-]+|[\s:.-]+$/g, "")
    .trim();
  // "(MCH) Mean Corpuscular Haemoglobin" -> "Mean Corpuscular Haemoglobin (MCH)"
  const leadingAbbreviation = name.match(/^\(([A-Za-z0-9/ -]{1,12})\)\s+(.+)$/);
  if (leadingAbbreviation) name = `${leadingAbbreviation[2]} (${leadingAbbreviation[1]})`;
  return name;
}

function isValidName(name: string): boolean {
  return name.length >= 2 && name.length <= MAX_NAME_LENGTH && NAME_START.test(name) && !LOOKS_LIKE_RANGE.test(name);
}

/** A test name wrapped onto the line(s) between its row and the closing "Method:" line. */
function collectWrappedName(lines: string[], start: number): { text: string; consumed: number } {
  const wrapped: string[] = [];
  let j = start;
  while (
    j < lines.length &&
    wrapped.length < 2 &&
    NAME_START.test(lines[j]) &&
    !lines[j].includes("\t") &&
    !METHOD_LINE.test(lines[j]) &&
    !BLOCK_BREAK.test(lines[j])
  ) {
    wrapped.push(lines[j]);
    j++;
  }
  if (wrapped.length && j < lines.length && METHOD_LINE.test(lines[j])) {
    return { text: ` ${wrapped.join(" ")}`, consumed: wrapped.length };
  }
  return { text: "", consumed: 0 };
}

export function parseResultFirstLayout(rawText: string, patient: PatientInfo = {}): ParsedLabResult[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const results: ParsedLabResult[] = [];

  for (let i = 0; i < lines.length; i++) {
    const cells = lines[i].split(/\t+/).map((c) => c.trim()).filter(Boolean);
    const hasInlineName = cells.length > 1;
    const left = hasInlineName ? cells.slice(0, -1).join(" ") : lines[i];
    const valueMatch = left.match(VALUE_FIRST);
    if (!valueMatch) continue;

    let rawName: string;
    const extraRangeLines: string[] = [];
    let lastConsumed = i;

    if (hasInlineName) {
      const wrapped = collectWrappedName(lines, i + 1);
      rawName = cells[cells.length - 1] + wrapped.text;
      lastConsumed = i + wrapped.consumed;
    } else {
      // Multi-line range: scan forward to the closing "Method:" line; the name is the line before it.
      let methodIdx = -1;
      for (let j = i + 1; j < lines.length && j - i <= MAX_BLOCK_LINES; j++) {
        if (METHOD_LINE.test(lines[j])) {
          methodIdx = j;
          break;
        }
        if (BLOCK_BREAK.test(lines[j]) || lines[j].includes("\t")) break;
        extraRangeLines.push(lines[j]);
      }
      if (methodIdx === -1 || extraRangeLines.length === 0) continue;
      rawName = extraRangeLines.pop() as string;
      lastConsumed = methodIdx;
    }

    const name = tidyName(rawName);
    if (!isValidName(name)) {
      i = lastConsumed;
      continue;
    }

    const value = Number(valueMatch[1]);
    if (!Number.isFinite(value)) {
      i = lastConsumed;
      continue;
    }

    const { unit, remainder } = extractUnit(valueMatch[2]);
    const { low, high } = pickReference([remainder, ...extraRangeLines], patient);
    results.push({ testName: name, value, unit, referenceLow: low, referenceHigh: high });
    i = lastConsumed;
  }

  return results;
}
