import { describe, expect, it } from "vitest";
import { contentDisposition } from "./content-disposition";

describe("contentDisposition", () => {
  it("genera headers válidos con tildes descompuestas, espacios raros, emojis y comillas", () => {
    for (const name of ["Cami\u0301on.pdf", "Captura 10.30\u202fp. m..png", "🤒 \"alta\"\r\n.pdf", "\ud800.pdf"]) {
      const value = contentDisposition("inline", name);
      expect(() => new Headers({ "Content-Disposition": value })).not.toThrow();
    }
  });

  it("conserva el nombre real y ofrece una alternativa ASCII", () => {
    expect(contentDisposition("inline", "Cami\u0301on.pdf")).toBe(
      `inline; filename="Camion.pdf"; filename*=UTF-8''Cam%C3%ADon.pdf`,
    );
  });
});
