import { describe, expect, it } from "vitest";
import { capital, medida, num } from "./texto";

describe("textos y números como se escriben acá", () => {
  it("pasa los nombres en mayúsculas a oración, con tildes", () => {
    expect(capital("RÚSTICA")).toBe("Rústica");
    expect(capital("ÑANDÚ GRANDE")).toBe("Ñandú grande");
    expect(capital("")).toBe("");
  });

  it("usa la coma decimal y solo los decimales que hacen falta", () => {
    expect(num(6)).toBe("6,00");
    expect(num(-1.255, 1)).toBe("-1,3");
    expect(medida(48)).toBe("48");
    expect(medida(62.5)).toBe("62,5");
    expect(medida(3.456)).toBe("3,46");
  });
});
