import { describe, expect, it } from "vitest";
import { formatTimestampDate, todayDbDate, toDateInputValue } from "./dates";

describe("fecha de Argentina (UTC−3)", () => {
  it("a las 22:30 del 31/12 sigue siendo 31/12", () => {
    const now = new Date("2027-01-01T01:30:00.000Z");
    expect(toDateInputValue(todayDbDate(now))).toBe("2026-12-31");
    expect(formatTimestampDate(now)).toBe("31/12/2026");
  });
  it("cambia de día a las 00:00 argentinas", () => {
    expect(toDateInputValue(todayDbDate(new Date("2026-12-18T02:59:59.000Z")))).toBe("2026-12-17");
    expect(toDateInputValue(todayDbDate(new Date("2026-12-18T03:00:00.000Z")))).toBe("2026-12-18");
  });
});
