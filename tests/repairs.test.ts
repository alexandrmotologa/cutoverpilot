import { describe, expect, it } from "vitest";
import {
  analyzeDateColumn,
  normalizeDateValue,
  normalizePhoneE164,
  normalizeVatKey,
  repairMojibakeAndWhitespace,
} from "@/lib/domain/repairs";

describe("Deterministic mojibake, E.164, VAT, and date-locale repairs", () => {
  it("repairs Windows-1250 and cedilla Romanian mojibake cleanly", () => {
    const fixed = repairMojibakeAndWhitespace("AgroTech ChiÅŸinÄƒu   SRL");
    expect(fixed.value).toBe("AgroTech Chișinău SRL");
    expect(fixed.changedByMojibake).toBe(true);

    const cedilla = repairMojibakeAndWhitespace("Ştefan Ţurcanu");
    expect(cedilla.value).toBe("Ștefan Țurcanu");
    expect(cedilla.changedByMojibake).toBe(true);

    // Valid Nordic Å followed by space/letters must not be corrupted into Š
    const nordic = repairMojibakeAndWhitespace("Århus Logistics ApS");
    expect(nordic.value).toBe("Århus Logistics ApS");
    expect(nordic.changedByMojibake).toBe(false);
  });

  it("normalizes local phones including tel: prefix and extensions into E.164", () => {
    expect(normalizePhoneE164("069 123 456", "MD")).toEqual({
      ok: true,
      value: "+37369123456",
      changed: true,
    });
    expect(normalizePhoneE164("tel: 0722-415-890 ext. 12", "RO")).toEqual({
      ok: true,
      value: "+40722415890",
      changed: true,
    });
    expect(normalizePhoneE164("0722-415-890", "RO")).toEqual({
      ok: true,
      value: "+40722415890",
      changed: true,
    });
    expect(normalizePhoneE164("0049 30 901820", "DE")).toEqual({
      ok: true,
      value: "+4930901820",
      changed: true,
    });
    expect(normalizePhoneE164("call-john", "MD").ok).toBe(false);
    expect(normalizePhoneE164("123", "MD").ok).toBe(false);
  });

  it("canonicalizes VAT/IDNO keys across country prefixes and hyphens", () => {
    expect(normalizeVatKey("MD-100293")).toBe(normalizeVatKey("100293"));
    expect(normalizeVatKey("ro 448-120")).toBe("448120");
  });

  it("flags ambiguous MM/DD vs DD/MM dates instead of guessing in AUTO mode", () => {
    const analysis = analyzeDateColumn(
      [
        { rowIndex: 0, value: "04/05/2026" },
        { rowIndex: 1, value: "2026-12-15" },
      ],
      "AUTO"
    );
    expect(analysis.detectedOrder).toBe("AMBIGUOUS");
    expect(analysis.ambiguousRowIndices).toEqual([0]);

    const resAuto = normalizeDateValue("04/05/2026", analysis.detectedOrder);
    expect(resAuto.ok).toBe(false);
    if (!resAuto.ok) expect(resAuto.ambiguous).toBe(true);

    const euAnalysis = analyzeDateColumn(
      [{ rowIndex: 0, value: "04/05/2026" }],
      "EU_DMY"
    );
    expect(euAnalysis.detectedOrder).toBe("DMY");
    expect(normalizeDateValue("04/05/2026", euAnalysis.detectedOrder)).toEqual({
      ok: true,
      value: "2026-05-04",
      changed: true,
    });
  });
});
