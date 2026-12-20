import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";

import { ScreenTitle, SectionTitle } from "@/components/ScreenTitle";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { CONTACT, PROJECT_TYPES, inquiryMessage, validateInquiry, type Inquiry, type InquiryErrors } from "@/lib/contacto";
import { readable } from "@/lib/layout";
import { openLink, openWhatsApp } from "@/lib/links";
import { keyboardScrollProps } from "@/lib/motion";
import { useTabScreenPadding } from "@/lib/screen";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";

const LINKS = [
  { label: "WhatsApp", value: CONTACT.whatsappLabel, url: CONTACT.whatsapp },
  { label: "Email", value: CONTACT.email, url: `mailto:${CONTACT.email}` },
  { label: "Instagram", value: "@sch_construcciones_", url: CONTACT.instagram },
  { label: "Facebook", value: "SCH Construcciones", url: CONTACT.facebook },
  { label: "Sitio web", value: "schconstrucciones.lovable.app", url: CONTACT.site },
  { label: "Privacidad", value: "Cómo usamos tus datos", url: `${CONTACT.site}/privacidad` },
];

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <View className="gap-stack">
      <Text className="text-[15px] font-semibold leading-[20px] text-foreground">{label}</Text>
      {children}
      {error ? <Text className="text-[13px] leading-[18px] text-destructive">{error}</Text> : null}
    </View>
  );
}

export default function ContactoScreen() {
  const pad = useTabScreenPadding();
  const c = useThemeColors();
  const toast = useToast();
  const [form, setForm] = useState<Inquiry>({ nombre: "", telefono: "", tipo: PROJECT_TYPES[0], ubicacion: "", descripcion: "" });
  const [errors, setErrors] = useState<InquiryErrors>({});
  const set = (patch: Partial<Inquiry>) => setForm((f) => ({ ...f, ...patch }));

  const enviar = async () => {
    const found = validateInquiry(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const opened = await openWhatsApp(inquiryMessage(form));
    if (!opened) toast.show({ message: `No pudimos abrir WhatsApp. Escribinos al ${CONTACT.whatsappLabel}.` });
  };
  const abrir = async (url: string) => {
    if (!(await openLink(url))) toast.show({ message: "No pudimos abrir el enlace." });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        className="flex-1 bg-background"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        {...keyboardScrollProps}
        contentContainerStyle={{ ...readable, paddingHorizontal: space.margin, paddingTop: pad.paddingTop, paddingBottom: pad.paddingBottom }}
      >
        <ScreenTitle title="Contacto" caption="Contanos tu proyecto y te respondemos por WhatsApp" />

        <View className="gap-inset">
          <Field label="Nombre" error={errors.nombre}>
            <Input value={form.nombre} onChangeText={(nombre) => set({ nombre })} placeholder="Tu nombre" autoComplete="name" textContentType="name" maxLength={100} accessibilityLabel="Nombre" />
          </Field>
          <Field label="Teléfono" error={errors.telefono}>
            <Input value={form.telefono} onChangeText={(telefono) => set({ telefono })} placeholder="099 123 456" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={25} accessibilityLabel="Teléfono" />
          </Field>
          <Field label="Tipo de proyecto">
            <View className="flex-row flex-wrap gap-stack" accessibilityRole="radiogroup">
              {PROJECT_TYPES.map((tipo) => {
                const selected = form.tipo === tipo;
                return (
                  <Pressable
                    key={tipo}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => set({ tipo })}
                    className={`min-h-[44px] items-center justify-center rounded-control px-4 active:opacity-70 ${selected ? "bg-primary" : "bg-secondary"}`}
                  >
                    <Text className={`text-[15px] leading-[20px] ${selected ? "font-semibold text-primary-foreground" : "text-foreground"}`}>{tipo}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>
          <Field label="Ubicación de la obra" error={errors.ubicacion}>
            <Input value={form.ubicacion} onChangeText={(ubicacion) => set({ ubicacion })} placeholder="Punta del Diablo, La Paloma…" maxLength={150} accessibilityLabel="Ubicación de la obra" />
          </Field>
          <Field label="Descripción (opcional)">
            <Input value={form.descripcion} onChangeText={(descripcion) => set({ descripcion })} placeholder="Metros, ambientes, plazos…" multiline maxLength={1000} className="min-h-[96px]" style={{ textAlignVertical: "top" }} accessibilityLabel="Descripción, opcional" />
          </Field>
          <Button className="min-h-[52px]" onPress={enviar}>Enviar por WhatsApp</Button>
        </View>

        <View className="pt-pause">
          <SectionTitle>SCH Construcciones</SectionTitle>
          <Text className="pb-item text-[15px] leading-[20px] text-muted-foreground">{CONTACT.address}</Text>
          <View className="overflow-hidden rounded-card bg-card">
            {LINKS.map((link, i) => (
              <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={`${link.label}: ${link.value}`} onPress={() => abrir(link.url)} className="min-h-[56px] flex-row items-center pl-inset active:bg-secondary">
                <View className={`min-h-[56px] flex-1 flex-row items-center gap-item py-item pr-inset ${i < LINKS.length - 1 ? "border-b-hairline border-border" : ""}`}>
                  <Text className="text-[17px] leading-[22px] text-foreground">{link.label}</Text>
                  <Text className="flex-1 text-right text-[15px] leading-[20px] text-muted-foreground">{link.value}</Text>
                  <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={c.mutedForeground} />
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
