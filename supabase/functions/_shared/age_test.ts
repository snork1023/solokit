import { getAgeFromDate } from "./age.ts";

Deno.test("accepts the thirteenth birthday but not the day before", () => {
  const today = new Date("2026-12-21T12:00:00Z");
  if (getAgeFromDate("2013-12-21", today) !== 13) throw new Error("Thirteenth birthday was not accepted.");
  if (getAgeFromDate("2013-12-22", today) !== 12) throw new Error("Birthday before age 13 was not detected.");
});

Deno.test("handles leap-day birthdays and rejects invalid dates", () => {
  if (getAgeFromDate("2012-02-29", new Date("2025-02-28T12:00:00Z")) !== 12) throw new Error("Leap-day birthday advanced too early.");
  if (getAgeFromDate("2012-02-29", new Date("2025-03-01T12:00:00Z")) !== 13) throw new Error("Leap-day birthday did not advance.");
  const today = new Date("2026-12-21T12:00:00Z");
  for (const date of ["2024-02-30", "2027-01-01", "1899-12-31", "2013-2-01"]) {
    if (getAgeFromDate(date, today) !== null) throw new Error(`Invalid date accepted: ${date}`);
  }
});