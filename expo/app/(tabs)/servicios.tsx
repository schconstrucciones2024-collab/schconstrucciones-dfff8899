import { SymbolView } from "expo-symbols";
import * as WebBrowser from "expo-web-browser";
import { Pressable, ScrollView, View } from "react-native";

import { ScreenTitle, SectionTitle } from "@/components/ScreenTitle";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { CONTACT } from "@/lib/contacto";
import groups from "@/lib/data/servicios.json";
import { readable } from "@/lib/layout";
import { openWhatsApp } from "@/lib/links";
import { useTabScreenPadding } from "@/lib/screen";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";

type Service = { id: string; title: string; value: string; message: string };
type Group = { id: string; question: string; cta: string; message: string; services: Service[] };
const GROUPS = groups as Group[];

export default function ServiciosScreen() {
  const pad = useTabScreenPadding();
  const c = useThemeColors();
  const toast = useToast();

  const consultar = async (message: string) => {
    const opened = await openWhatsApp(message);
    if (!opened) toast.show({ message: `No pudimos abrir WhatsApp. Escribinos al ${CONTACT.whatsappLabel}.` });
  };
  const abrirDisenador = () => {
    WebBrowser.openBrowserAsync(`${CONTACT.site}/#disenar`).catch(() => toast.show({ message: "No pudimos abrir el diseñador 3D." }));
  };

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ ...readable, paddingHorizontal: space.margin, paddingTop: pad.paddingTop, paddingBottom: pad.paddingBottom }}
    >
      <ScreenTitle title="Servicios" caption="Construcción, ampliaciones y terminaciones en Rocha" />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Diseñá tu casa en 3D"
        onPress={abrirDisenador}
        className="min-h-[72px] flex-row items-center gap-item rounded-card bg-primary px-inset py-inset active:opacity-80"
      >
        <View className="flex-1 gap-[2px]">
          <Text className="text-[17px] font-bold leading-[22px] text-primary-foreground">Diseñá tu casa en 3D</Text>
          <Text className="text-[15px] leading-[20px] text-primary-foreground/80">Armá la planta, elegí materiales y mirá el precio</Text>
        </View>
        <SymbolView {...symbolProps("chevron.right")} size={18} tintColor={c.primaryForeground} />
      </Pressable>

      {GROUPS.map((group) => (
        <View key={group.id} className="pt-pause">
          <SectionTitle>{group.question}</SectionTitle>
          <View className="overflow-hidden rounded-card bg-card">
            {group.services.map((service, i) => (
              <Pressable
                key={service.id}
                accessibilityRole="button"
                accessibilityLabel={`Consultar por ${service.title}`}
                onPress={() => consultar(service.message)}
                className="min-h-[64px] flex-row items-center gap-item pl-inset active:bg-secondary"
              >
                <View className={`flex-1 flex-row items-center gap-item py-item pr-inset ${i < group.services.length - 1 ? "border-b-hairline border-border" : ""}`}>
                  <View className="flex-1 gap-[2px]">
                    <Text className="text-[17px] font-semibold leading-[22px] text-foreground">{service.title}</Text>
                    <Text className="text-[15px] leading-[20px] text-muted-foreground">{service.value}</Text>
                  </View>
                  <SymbolView {...symbolProps("chevron.right")} size={14} tintColor={c.mutedForeground} />
                </View>
              </Pressable>
            ))}
          </View>
          <Button variant="tinted" className="mt-item min-h-[48px]" onPress={() => consultar(group.message)}>{group.cta}</Button>
        </View>
      ))}
    </ScrollView>
  );
}
