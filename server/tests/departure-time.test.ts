import { describe, expect, it } from "vitest";
import { bookingCutoffAt, isBookingClosed, nairobiDateString, nairobiDayRange } from "../src/lib/departure-time";

describe("departure-time (Africa/Nairobi)", () => {
  it("computes Nairobi date around midnight UTC", () => {
    // 2027-01-01 21:30:00Z is 2027-01-02 00:30:00 in Nairobi (+03:00)
    expect(nairobiDateString(new Date("2027-01-01T21:30:00Z"))).toBe("2027-01-02");
    // 2027-01-01 20:59:59Z is still 2027-01-01 in Nairobi
    expect(nairobiDateString(new Date("2027-01-01T20:59:59Z"))).toBe("2027-01-01");
  });

  it("builds Nairobi day range and closes booking 15 minutes before departure", () => {
    const { start, end } = nairobiDayRange("2027-01-02");
    expect(start.toISOString()).toBe("2027-01-01T21:00:00.000Z"); // 00:00 Nairobi
    expect(end.toISOString()).toBe("2027-01-02T21:00:00.000Z");

    const departure = new Date("2027-01-02T06:00:00Z"); // 09:00 Nairobi
    const cutoff = bookingCutoffAt(departure);
    expect(cutoff.toISOString()).toBe("2027-01-02T05:45:00.000Z");
    expect(isBookingClosed(departure, new Date("2027-01-02T05:44:59Z"))).toBe(false);
    expect(isBookingClosed(departure, new Date("2027-01-02T05:45:00Z"))).toBe(true);
  });
});
