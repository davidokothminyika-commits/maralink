import { DEFAULT_KENYA_PHONE_LENGTH, type KenyanPhoneLengthConfig } from "@maralink/shared";

let cached: KenyanPhoneLengthConfig = { ...DEFAULT_KENYA_PHONE_LENGTH };
let loaded = false;

export function getPhoneConfig(): KenyanPhoneLengthConfig {
  return cached;
}

export async function loadPhoneConfig(): Promise<KenyanPhoneLengthConfig> {
  if (loaded) return cached;
  try {
    const res = await fetch("/api/v1/config/public");
    if (!res.ok) return cached;
    const body = await res.json();
    const phone = body?.data?.phone;
    const min = Number(phone?.minLocalDigits);
    const max = Number(phone?.maxLocalDigits);
    if (Number.isInteger(min) && Number.isInteger(max) && min >= 1 && max >= min) {
      cached = { minLocalDigits: min, maxLocalDigits: max };
    }
    loaded = true;
  } catch {
    // keep defaults
  }
  return cached;
}
