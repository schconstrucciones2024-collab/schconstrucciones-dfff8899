import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderActions } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ZoomTarget } from "@/components/ui/ZoomLink";
import { CONTACT } from "@/lib/contacto";
import { readable } from "@/lib/layout";
import { openWhatsApp } from "@/lib/links";
import { findObra } from "@/lib/obras";
import { hairline, radius, space, useThemeColors } from "@/lib/theme";

export default function ObraScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const obra = findObra(slug);
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const toast = useToast();

  if (!obra) {
    return (
      <View className="flex-1 items-center justify-center gap-inset bg-background px-margin">
        <Text className="text-center text-[17px] leading-[22px] text-foreground">No encontramos esta obra.</Text>
        <Button onPress={() => router.replace("/")}>Ver todas las obras</Button>
      </View>
    );
  }

  const [cover, ...rest] = obra.photos;
  const consultar = async () => {
    const opened = await openWhatsApp(`Hola SCH, vi la obra «${obra.name}» en la app y quiero consultar por un proyecto similar.`);
    if (!opened) toast.show({ message: `No pudimos abrir WhatsApp. Escribinos al ${CONTACT.whatsappLabel}.` });
  };
  const compartir = () => {
    const url = `${CONTACT.site}/proyectos/${obra.slug}`;
    void Share.share({ message: `${obra.name} · SCH Construcciones\n${url}`, url }).catch(() => undefined);
  };

  return (
    <ScrollView className="flex-1 bg-background" contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: insets.bottom + space.group }}>
      <HeaderActions actions={[{ icon: "square.and.arrow.up", label: "Compartir", onPress: compartir }]} tint="#ffffff" />
      <ZoomTarget>
        {cover ? <Image source={cover.source} contentFit="cover" style={{ width: "100%", aspectRatio: cover.ratio, maxHeight: 620, backgroundColor: c.muted }} accessibilityLabel={`Foto de ${obra.name}`} /> : null}
      </ZoomTarget>

      <View className="gap-group px-margin pt-group" style={readable}>
        <View className="gap-stack">
          <Text accessibilityRole="header" className="text-[34px] font-extrabold leading-[41px] tracking-tight text-foreground">{obra.name}</Text>
          <Text className="text-[17px] leading-[22px] text-muted-foreground">{[obra.subtitle, obra.year].filter(Boolean).join(" · ")}</Text>
          <Text className="pt-stack text-[17px] leading-[24px] text-foreground">{obra.description}</Text>
        </View>

        <View>
          <Text accessibilityRole="header" className="pb-stack text-[22px] font-bold leading-[28px] text-foreground">Datos del proyecto</Text>
          {(obra.location ? [["Ubicación", obra.location], ...obra.data.filter(([label]) => label !== "Ubicación")] : obra.data).map(([label, value], i, list) => (
            <View key={label} className={`min-h-[44px] flex-row items-center gap-item py-item ${i < list.length - 1 ? "border-b-hairline border-border" : ""}`}>
              <Text className="w-[38%] text-[15px] leading-[20px] text-muted-foreground">{label}</Text>
              <Text className="flex-1 text-right text-[15px] font-semibold leading-[20px] text-foreground">{value}</Text>
            </View>
          ))}
        </View>

        <View>
          <Text accessibilityRole="header" className="pb-item text-[22px] font-bold leading-[28px] text-foreground">Ambientes y trabajos</Text>
          <View className="gap-stack">
            {obra.spaces.map((space_) => (
              <Text key={space_} className="text-[17px] leading-[22px] text-foreground">{space_}</Text>
            ))}
          </View>
          {obra.note ? <Text className="pt-inset text-[15px] leading-[20px] text-muted-foreground">{obra.note}</Text> : null}
        </View>

        {rest.length > 0 ? (
          <View className="gap-item">
            {rest.map((photo, i) => (
              <Image
                key={i}
                source={photo.source}
                contentFit="cover"
                transition={200}
                accessibilityLabel={`${obra.name}, imagen ${i + 2}`}
                style={{ width: "100%", aspectRatio: photo.ratio, borderRadius: radius.card, borderWidth: hairline, borderColor: c.border, backgroundColor: c.muted }}
              />
            ))}
          </View>
        ) : null}

        <Button className="min-h-[52px]" onPress={consultar}>Consultar por una obra así</Button>
      </View>
    </ScrollView>
  );
}
