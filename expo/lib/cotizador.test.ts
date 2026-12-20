import { expect, test } from "bun:test";

import { formatUSD, quote } from "./cotizador";

test("woodframe cobra la tarifa por m² sin descuento", () => {
  expect(quote("woodframe", "rustica", 40, "local").total).toBe(34000);
  expect(quote("woodframe", "allwood", 100, "local").rate).toBe(990);
});

test("tradicional bonifica 5% desde 65 m² y 8% desde 90 m²", () => {
  expect(quote("tradicional", "esencial", 64, "local").rate).toBe(1200);
  expect(quote("tradicional", "esencial", 65, "local").rate).toBe(1140);
  expect(quote("tradicional", "esencial", 90, "local").rate).toBe(1104);
});

test("la logística suma el porcentaje de la zona sobre la obra", () => {
  const q = quote("woodframe", "moderna", 50, "medium");
  expect(q.base).toBe(45000);
  expect(q.surcharge).toBe(4500);
  expect(q.total).toBe(49500);
});

test("la superficie queda entre 10 y 500 m²", () => {
  expect(quote("woodframe", "rustica", 3, "local").area).toBe(10);
  expect(quote("woodframe", "rustica", 900, "local").area).toBe(500);
  expect(formatUSD(34000)).toBe("USD 34.000");
});
