import { describe, expect, it } from "vitest";
import {
  MAX_CSV_ROWS,
  neutralizeCsvCell,
  parseCsvText,
  serializeCsv,
} from "@/lib/domain/csv";

describe("RFC-4180 CSV parser and formula neutralization", () => {
  it("strips UTF-8 BOM, auto-detects semicolon delimiter, and parses quoted multiline cells", () => {
    const raw =
      '\uFEFFaccount_id;company_name;notes\r\n"ACC-1";"AgroTech ""Moldova"" SRL";"Line 1\nLine 2"\r\n';
    const parsed = parseCsvText(raw);

    expect(parsed.delimiter).toBe(";");
    expect(parsed.headers).toEqual(["account_id", "company_name", "notes"]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].company_name).toBe('AgroTech "Moldova" SRL');
    expect(parsed.rows[0].notes).toBe("Line 1\nLine 2");
  });

  it("deduplicates duplicate header names and aligns ragged rows", () => {
    const raw = "id,phone,phone\n1,069123456\n2,069111222,079111222,extra";
    const parsed = parseCsvText(raw);

    expect(parsed.headers).toEqual(["id", "phone", "phone (2)"]);
    expect(parsed.warnings.length).toBe(2);
    expect(parsed.rows[0]["phone (2)"]).toBe("");
  });

  it("rejects empty files, header-only files, and >2,500 data rows", () => {
    expect(() => parseCsvText("   ")).toThrow(/empty/i);
    expect(() => parseCsvText("a,b,c\n")).toThrow(/zero data rows/i);

    const rows = Array.from({ length: MAX_CSV_ROWS + 1 }, (_, i) => `id_${i},Val`);
    const huge = `id,name\n${rows.join("\n")}`;
    expect(() => parseCsvText(huge)).toThrow(/2,500/);
  });

  it("neutralizes formula injection payloads deterministically", () => {
    expect(neutralizeCsvCell("=cmd|' /C calc'!A0", true)).toBe("'=cmd|' /C calc'!A0");
    expect(neutralizeCsvCell("@SUM(1+1)", true)).toBe("'@SUM(1+1)");
    expect(neutralizeCsvCell("+37369123456", true)).toBe("'+37369123456");
    expect(neutralizeCsvCell("+37369123456", false)).toBe("+37369123456");
    expect(neutralizeCsvCell("+1+1", false)).toBe("'+1+1");

    const csv = serializeCsv(["id", "formula"], [{ id: "1", formula: "=HYPERLINK()" }], {
      strictFormulaNeutralization: true,
    });
    expect(csv).toContain("'=HYPERLINK()");
  });
});
