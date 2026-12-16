import type { DateLocalePreference } from "@/lib/storage/types";

const MOJIBAKE_REPLACEMENTS: Array<[string, string]> = [
  // Double-encoded UTF-8 interpreted as Windows-1252 / Windows-1250
  ["Ã„Æ’", "ă"],
  ["Ã„â€š", "Ă"],
  ["Ã…Å¸", "ș"],
  ["Ã…Åž", "Ș"],
  ["Ã…Â£", "ț"],
  ["Ã…Â¢", "Ț"],
  ["ÃƒÂ¢", "â"],
  ["Ãƒâ€š", "Â"],
  ["ÃƒÂ®", "î"],
  ["ÃƒÅ½", "Î"],
  // Single-layer UTF-8 bytes interpreted as ISO-8859-1 / Windows-1252
  ["Äƒ", "ă"],
  ["Ä‚", "Ă"],
  ["ÅŸ", "ș"],
  ["Åž", "Ș"],
  ["Å£", "ț"],
  ["Å¢", "Ț"],
  ["È™", "ș"],
  ["È˜", "Ș"],
  ["È›", "ț"],
  ["Èš", "Ț"],
  ["Ã¢", "â"],
  ["Ã‚", "Â"],
  ["Ã®", "î"],
  ["ÃŽ", "Î"],
  ["Ã¼", "ü"],
  ["Ãœ", "Ü"],
  ["Ã¶", "ö"],
  ["Ã–", "Ö"],
  ["Ã¤", "ä"],
  ["Ã„", "Ä"],
  ["Ã©", "é"],
  ["Ã¨", "è"],
  ["Ã¡", "á"],
  ["Ã±", "ñ"],
  ["Å¡", "š"],
  ["Ã…Â ", "Š"],
  ["Ä‡", "ć"],
  ["ÄŒ", "Č"],
  ["Ä", "č"],
  ["Å‚", "ł"],
  ["Å", "Ł"],
  ["â€™", "'"],
  ["â€œ", '"'],
  ["â€", '"'],
  ["â€“", "-"],
  ["â€”", "-"],
  // Cedilla Romanian legacy forms -> comma-below modern standard
  ["ş", "ș"],
  ["Ş", "Ș"],
  ["ţ", "ț"],
  ["Ţ", "Ț"],
];

export function repairMojibakeAndWhitespace(input: string): {
  value: string;
  changedByMojibake: boolean;
  changedByWhitespace: boolean;
} {
  let current = input;
  let changedByMojibake = false;

  for (const [corrupt, fixed] of MOJIBAKE_REPLACEMENTS) {
    if (current.includes(corrupt)) {
      current = current.split(corrupt).join(fixed);
      changedByMojibake = true;
    }
  }

  const trimmed = current.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
  const changedByWhitespace = !changedByMojibake && trimmed !== input;

  return {
    value: trimmed,
    changedByMojibake,
    changedByWhitespace,
  };
}

const COUNTRY_CALLING_CODES: Record<string, string> = {
  MD: "373",
  RO: "40",
  DE: "49",
  FR: "33",
  GB: "44",
  UK: "44",
  US: "1",
  CA: "1",
  NL: "31",
  PL: "48",
  IT: "39",
  ES: "34",
  AT: "43",
  CH: "41",
  BE: "32",
  CZ: "420",
  HU: "36",
  BG: "359",
  UA: "380",
};

export function normalizeCountryCode(raw: string, fallback = "MD"): string {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return fallback;
  if (cleaned === "MOLDOVA" || cleaned === "REPUBLIC OF MOLDOVA") return "MD";
  if (cleaned === "ROMANIA") return "RO";
  if (cleaned === "GERMANY" || cleaned === "DEUTSCHLAND") return "DE";
  if (cleaned === "FRANCE") return "FR";
  if (cleaned === "UNITED KINGDOM" || cleaned === "UK") return "GB";
  if (cleaned === "UNITED STATES" || cleaned === "USA") return "US";
  if (/^[A-Z]{2}$/.test(cleaned)) return cleaned;
  return fallback;
}

export function normalizePhoneE164(
  rawPhone: string,
  countryCode: string,
  fallbackCountry = "MD"
): { ok: true; value: string; changed: boolean } | { ok: false; reason: string } {
  let trimmed = rawPhone.trim();
  if (!trimmed) {
    return { ok: true, value: "", changed: false };
  }

  trimmed = trimmed
    .replace(/^(tel|phone|mob|mobile)\s*:\s*/i, "")
    .replace(/\s*(ext\.?|x|#)\s*\d+$/i, "")
    .trim();

  if (!trimmed) {
    return { ok: false, reason: "Phone value is empty after prefix cleanup." };
  }

  // Reject values containing alphabetic letters
  if (/[a-zA-Z]/.test(trimmed)) {
    return { ok: false, reason: "Phone value contains non-numeric characters." };
  }

  const isoCountry = normalizeCountryCode(countryCode, fallbackCountry);
  const callingCode = COUNTRY_CALLING_CODES[isoCountry] ?? COUNTRY_CALLING_CODES[fallbackCountry] ?? "373";

  const stripped = trimmed.replace(/[\s().-]/g, "");
  let digits = "";

  if (stripped.startsWith("+")) {
    digits = stripped.slice(1);
  } else if (stripped.startsWith("00")) {
    digits = stripped.slice(2);
  } else if (stripped.startsWith("0")) {
    digits = callingCode + stripped.slice(1);
  } else if (stripped.startsWith(callingCode) && stripped.length >= 9) {
    digits = stripped;
  } else {
    digits = callingCode + stripped;
  }

  if (!/^\d{8,15}$/.test(digits)) {
    return {
      ok: false,
      reason: `Normalized digit count (${digits.length}) is outside valid E.164 range (8 to 15 digits).`,
    };
  }

  const normalized = `+${digits}`;
  return {
    ok: true,
    value: normalized,
    changed: normalized !== trimmed,
  };
}

export function normalizeVatKey(rawVat: string): string {
  const upper = rawVat.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!upper) return "";
  // Strip common 2-letter EU/MD VAT prefixes so MD-100293 collides with 100293
  return upper.replace(/^(MD|RO|DE|FR|GB|NL|PL|IT|ES|AT|BE|CZ|HU|BG)/, "");
}

export interface DateColumnAnalysis {
  detectedOrder: "ISO" | "DMY" | "MDY" | "AMBIGUOUS";
  ambiguousRowIndices: number[];
  invalidRowIndices: number[];
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function analyzeDateColumn(
  values: Array<{ rowIndex: number; value: string }>,
  preference: DateLocalePreference
): DateColumnAnalysis {
  let dmyOnlyCount = 0;
  let mdyOnlyCount = 0;
  let isoCount = 0;
  const ambiguousRowIndices: number[] = [];
  const invalidRowIndices: number[] = [];

  for (const item of values) {
    const v = item.value.trim();
    if (!v) continue;

    const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(v);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      if (!isValidCalendarDate(y, m, d)) {
        invalidRowIndices.push(item.rowIndex);
      } else {
        isoCount++;
      }
      continue;
    }

    const slashMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(v);
    if (!slashMatch) {
      invalidRowIndices.push(item.rowIndex);
      continue;
    }

    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);

    if (p1 > 12 && p2 <= 12) {
      if (isValidCalendarDate(y, p2, p1)) {
        dmyOnlyCount++;
      } else {
        invalidRowIndices.push(item.rowIndex);
      }
    } else if (p2 > 12 && p1 <= 12) {
      if (isValidCalendarDate(y, p1, p2)) {
        mdyOnlyCount++;
      } else {
        invalidRowIndices.push(item.rowIndex);
      }
    } else if (p1 <= 12 && p2 <= 12) {
      if (!isValidCalendarDate(y, p2, p1) && !isValidCalendarDate(y, p1, p2)) {
        invalidRowIndices.push(item.rowIndex);
      } else if (p1 !== p2) {
        ambiguousRowIndices.push(item.rowIndex);
      }
    } else {
      invalidRowIndices.push(item.rowIndex);
    }
  }

  if (preference === "EU_DMY") {
    return { detectedOrder: "DMY", ambiguousRowIndices: [], invalidRowIndices };
  }
  if (preference === "US_MDY") {
    return { detectedOrder: "MDY", ambiguousRowIndices: [], invalidRowIndices };
  }

  if (dmyOnlyCount > 0 && mdyOnlyCount === 0) {
    return { detectedOrder: "DMY", ambiguousRowIndices: [], invalidRowIndices };
  }
  if (mdyOnlyCount > 0 && dmyOnlyCount === 0) {
    return { detectedOrder: "MDY", ambiguousRowIndices: [], invalidRowIndices };
  }
  if (ambiguousRowIndices.length === 0 && dmyOnlyCount === 0 && mdyOnlyCount === 0 && isoCount >= 0) {
    return { detectedOrder: "ISO", ambiguousRowIndices: [], invalidRowIndices };
  }

  return {
    detectedOrder: "AMBIGUOUS",
    ambiguousRowIndices,
    invalidRowIndices,
  };
}

export function normalizeDateValue(
  rawValue: string,
  order: "ISO" | "DMY" | "MDY" | "AMBIGUOUS"
): { ok: true; value: string; changed: boolean } | { ok: false; reason: string; ambiguous?: boolean } {
  const v = rawValue.trim();
  if (!v) return { ok: true, value: "", changed: false };

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(v);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (!isValidCalendarDate(y, m, d)) {
      return { ok: false, reason: `Invalid calendar date "${v}".` };
    }
    const iso = formatIsoDate(y, m, d);
    return { ok: true, value: iso, changed: iso !== v };
  }

  const slashMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(v);
  if (!slashMatch) {
    return { ok: false, reason: `Unrecognized date format "${v}".` };
  }

  const p1 = Number(slashMatch[1]);
  const p2 = Number(slashMatch[2]);
  const y = Number(slashMatch[3]);

  if (p1 === p2 && p1 <= 12 && isValidCalendarDate(y, p1, p2)) {
    const iso = formatIsoDate(y, p1, p2);
    return { ok: true, value: iso, changed: iso !== v };
  }

  if (p1 > 12 && p2 <= 12) {
    if (!isValidCalendarDate(y, p2, p1)) {
      return { ok: false, reason: `Invalid calendar date "${v}".` };
    }
    const iso = formatIsoDate(y, p2, p1);
    return { ok: true, value: iso, changed: iso !== v };
  }

  if (p2 > 12 && p1 <= 12) {
    if (!isValidCalendarDate(y, p1, p2)) {
      return { ok: false, reason: `Invalid calendar date "${v}".` };
    }
    const iso = formatIsoDate(y, p1, p2);
    return { ok: true, value: iso, changed: iso !== v };
  }

  if (order === "DMY") {
    if (!isValidCalendarDate(y, p2, p1)) {
      return { ok: false, reason: `Invalid DMY calendar date "${v}".` };
    }
    const iso = formatIsoDate(y, p2, p1);
    return { ok: true, value: iso, changed: iso !== v };
  }

  if (order === "MDY") {
    if (!isValidCalendarDate(y, p1, p2)) {
      return { ok: false, reason: `Invalid MDY calendar date "${v}".` };
    }
    const iso = formatIsoDate(y, p1, p2);
    return { ok: true, value: iso, changed: iso !== v };
  }

  return {
    ok: false,
    ambiguous: true,
    reason: `Date "${v}" is ambiguous between DD/MM/YYYY and MM/DD/YYYY.`,
  };
}
