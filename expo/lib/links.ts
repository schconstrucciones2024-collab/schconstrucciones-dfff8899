import { Linking } from "react-native";

import { whatsappUrl } from "./contacto";

/** Abre un enlace; devuelve false si el teléfono no pudo abrirlo. */
export async function openLink(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

export const openWhatsApp = (message: string): Promise<boolean> => openLink(whatsappUrl(message));
