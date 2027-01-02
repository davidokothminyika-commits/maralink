import { describe, expect, it } from "vitest";
import { getKenyanPhoneValidationReason, normalizeKenyanPhone, needsKenyanPhoneConfirmation, formatKenyanLocalDigitsForDisplay } from "@maralink/shared";

describe("phone normalization/config", () => {
  it("accepts 9-12 digits by default and normalizes formats", () => {
    expect(normalizeKenyanPhone("0712345678").e164).toBe("+254712345678");
    expect(normalizeKenyanPhone("+254712345678").e164).toBe("+254712345678");
    expect(normalizeKenyanPhone("254712345678").e164).toBe("+254712345678");
    expect(normalizeKenyanPhone("071234567890").e164).toBe("+25471234567890");
  });

  it("rejects too short/long and bad prefix without truncating", () => {
    expect(getKenyanPhoneValidationReason("07123456")).toBe("too_short");
    expect(getKenyanPhoneValidationReason("07123456789012")).toBe("too_long");
    expect(getKenyanPhoneValidationReason("0212345678")).toBe("invalid_prefix");
    expect(normalizeKenyanPhone("07123456789012").localDigits).toBe("7123456789012");
  });

  it("requires confirmation above 9 digits and formats readable groups", () => {
    expect(needsKenyanPhoneConfirmation("712345678")).toBe(false);
    expect(needsKenyanPhoneConfirmation("7123456789")).toBe(true);
    expect(formatKenyanLocalDigitsForDisplay("712345678901")).toBe("712 345 678 901");
  });
});
