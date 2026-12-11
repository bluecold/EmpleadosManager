import { describe, expect, it } from "vitest";
import { easterSundayUtc, getArgentineNationalHolidays } from "./ar-holidays";

describe("ar-holidays", () => {
  it("calcula el Domingo de Pascua exacto para años 2026–2029", () => {
    expect(easterSundayUtc(2026).toISOString().slice(0, 10)).toBe("2026-04-05");
    expect(easterSundayUtc(2027).toISOString().slice(0, 10)).toBe("2027-03-28");
    expect(easterSundayUtc(2028).toISOString().slice(0, 10)).toBe("2028-04-16");
    expect(easterSundayUtc(2029).toISOString().slice(0, 10)).toBe("2029-04-01");
  });

  it("genera los 17 feriados de 2026 con doble feriado el 02/04 (Malvinas + Jueves Santo)", () => {
    const holidays = getArgentineNationalHolidays(2026);
    expect(holidays).toHaveLength(17);

    const carnaval = holidays.filter((h) => h.name === "Carnaval").map((h) => h.dateIso);
    expect(carnaval).toEqual(["2026-02-16", "2026-02-17"]);

    const april2 = holidays.filter((h) => h.dateIso === "2026-04-02").map((h) => h.name);
    expect(april2).toContain("Jueves Santo");
    expect(april2).toContain("Día del Veterano y de los Caídos en Malvinas");

    const goodFriday = holidays.find((h) => h.name === "Viernes Santo");
    expect(goodFriday?.dateIso).toBe("2026-04-03");
  });

  it("calcula correctamente Carnaval y Semana Santa para 2027", () => {
    const holidays = getArgentineNationalHolidays(2027);
    expect(holidays).toHaveLength(17);

    const carnaval = holidays.filter((h) => h.name === "Carnaval").map((h) => h.dateIso);
    expect(carnaval).toEqual(["2027-02-08", "2027-02-09"]);

    const goodFriday = holidays.find((h) => h.name === "Viernes Santo");
    expect(goodFriday?.dateIso).toBe("2027-03-26");
  });
});
