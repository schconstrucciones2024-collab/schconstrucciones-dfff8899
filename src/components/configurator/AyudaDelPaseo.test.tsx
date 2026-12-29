import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { MOUSE_SUELTO } from "@/lib/capturaDelMouse";
import { AyudaDelPaseo, MiraDelPaseo } from "./AyudaDelPaseo";
import { useMouse } from "./mouseDelPaseo";

beforeEach(() => useMouse.setState({ ...MOUSE_SUELTO, apunta: false }));
const texto = () => document.body.textContent!;

describe("AyudaDelPaseo", () => {
  it("cuenta cómo se mira y cómo se sale, según quién tiene el mouse", () => {
    render(<AyudaDelPaseo tactil={false} corta={false} />);
    expect(texto()).toMatch(/El mouse está suelto: podés usar los botones/);
    expect(texto()).not.toMatch(/clic/);
    act(() => useMouse.setState({ modo: "capturado" }));
    expect(texto()).toMatch(/Mové el mouse para mirar, sin apretar nada/);
    expect(texto()).toMatch(/clic derecho solo suelta el mouse/);
    act(() => useMouse.setState({ modo: "libre", negado: true }));
    expect(texto()).toMatch(/Mové el mouse sobre la vista para mirar, sin apretar nada/);
    expect(texto()).toMatch(/no deja esconder el puntero/);
    expect(texto()).not.toMatch(/clic derecho/);
  });
  it("Escape está explicado siempre", () => {
    render(<AyudaDelPaseo tactil={false} corta={false} />);
    for (const m of [
      { modo: "suelto", negado: false },
      { modo: "capturado", negado: false },
      { modo: "libre", negado: false },
      { modo: "libre", negado: true },
    ] as const) {
      act(() => useMouse.setState(m));
      expect(texto()).toMatch(/Esc termina el recorrido/);
    }
  });
  it("con el dedo no habla del mouse ni del teclado", () => {
    render(<AyudaDelPaseo tactil corta={false} />);
    expect(texto()).toMatch(/palanca/);
    expect(texto()).not.toMatch(/mouse|Esc|clic/);
  });
});

describe("MiraDelPaseo", () => {
  const punto = () => document.querySelector(".paseo-mira");
  it("con el puntero capturado marca el centro, y avisa si ahí hay una puerta", () => {
    render(<MiraDelPaseo />);
    act(() => useMouse.setState({ modo: "capturado" }));
    expect(punto()).not.toHaveAttribute("data-apunta");
    act(() => useMouse.setState({ apunta: true }));
    expect(punto()).toHaveAttribute("data-apunta");
  });
  it("suelto, dice cómo volver a mirar; con el puntero a la vista no hace falta nada", () => {
    render(<MiraDelPaseo />);
    expect(screen.getByText("Hacé clic en la vista para mirar con el mouse")).toBeInTheDocument();
    expect(punto()).toBeNull();
    act(() => useMouse.setState({ modo: "libre" }));
    expect(texto()).toBe("");
  });
});
