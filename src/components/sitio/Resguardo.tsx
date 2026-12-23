import { Component, type ReactNode } from "react";

/** Si lo de adentro falla al dibujarse, no arrastra al resto de la página: avisa, y quien lo usa muestra la alternativa. */
export class Resguardo extends Component<
  { children: ReactNode; alFallar: () => void },
  { fallo: boolean }
> {
  override state = { fallo: false };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  override componentDidCatch() {
    this.props.alFallar();
  }
  override render() {
    return this.state.fallo ? null : this.props.children;
  }
}
