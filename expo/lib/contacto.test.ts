import { expect, test } from "bun:test";

import { inquiryMessage, validateInquiry, whatsappUrl } from "./contacto";

const ok = { nombre: "Lucía", telefono: "095 123 456", tipo: "Ampliación", ubicacion: "La Paloma", descripcion: "" } as const;

test("la consulta va al WhatsApp oficial de SCH", () => {
  expect(whatsappUrl("Hola SCH")).toBe("https://wa.me/59895564068?text=Hola%20SCH");
});

test("nombre, teléfono y ubicación son obligatorios; la descripción no", () => {
  expect(validateInquiry(ok)).toEqual({});
  expect(Object.keys(validateInquiry({ ...ok, nombre: "", telefono: "abc", ubicacion: "" }))).toEqual(["nombre", "telefono", "ubicacion"]);
  expect(inquiryMessage(ok)).toContain("Quiero consultar por ampliación");
});
