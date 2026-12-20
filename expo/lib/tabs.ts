import type { AndroidSymbol, SFSymbol } from "expo-symbols";

export type AppTab = {
  name: string;
  title: string;
  sf: { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
};

// Única lista de secciones: la usan la barra del teléfono y la de la vista rápida.
export const TABS: AppTab[] = [
  { name: "index", title: "Obras", sf: { default: "photo.on.rectangle", selected: "photo.fill.on.rectangle.fill" }, md: "photo_library" },
  { name: "cotizar", title: "Cotizar", sf: { default: "ruler", selected: "ruler.fill" }, md: "straighten" },
  { name: "servicios", title: "Servicios", sf: { default: "hammer", selected: "hammer.fill" }, md: "build" },
  { name: "contacto", title: "Contacto", sf: { default: "message", selected: "message.fill" }, md: "chat_bubble" },
];
