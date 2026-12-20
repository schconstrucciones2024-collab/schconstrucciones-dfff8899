import { Image } from "expo-image";
import { FlatList, View } from "react-native";

import { ScreenTitle } from "@/components/ScreenTitle";
import { Text } from "@/components/ui/Text";
import { ZoomLink } from "@/components/ui/ZoomLink";
import { useColumns } from "@/lib/layout";
import { OBRAS, type Obra } from "@/lib/obras";
import { useTabScreenPadding } from "@/lib/screen";
import { hairline, radius, space, useThemeColors } from "@/lib/theme";

const logo = require("../../assets/logo-sch.png");

function Header() {
  return (
    <View>
      <View className="flex-row items-center gap-stack pb-group">
        <Image source={logo} style={{ width: 36, height: 37 }} contentFit="contain" accessibilityLabel="Logo de SCH Construcciones" />
        <Text className="text-[13px] font-bold leading-[18px] tracking-[3px] text-foreground">SCH CONSTRUCCIONES</Text>
      </View>
      <ScreenTitle title="Obras" caption="Proyectos reales en Punta del Diablo, Rocha" />
    </View>
  );
}

export default function ObrasScreen() {
  const pad = useTabScreenPadding();
  const c = useThemeColors();
  const { columns, width } = useColumns(300, space.inset);

  const renderItem = ({ item }: { item: Obra }) => {
    const cover = item.photos[0]!;
    return (
      <ZoomLink
        href={{ pathname: "/obra/[slug]", params: { slug: item.slug } }}
        accessibilityLabel={`${item.name}${item.year ? `, ${item.year}` : ""}`}
        style={{ width, marginBottom: space.group }}
      >
        <Image
          source={cover.source}
          contentFit="cover"
          transition={200}
          style={{ width, aspectRatio: cover.ratio, borderRadius: radius.card, borderWidth: hairline, borderColor: c.border, backgroundColor: c.muted }}
        />
        <View className="flex-row items-baseline gap-item pt-item">
          <Text className="flex-1 text-[22px] font-bold leading-[28px] text-foreground">{item.name}</Text>
          {item.year ? <Text className="text-[15px] leading-[20px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{item.year}</Text> : null}
        </View>
        <Text className="pt-inline text-[15px] leading-[20px] text-muted-foreground">{item.preSCH ? "Trayectoria de la Familia Sánchez" : item.subtitle}</Text>
      </ZoomLink>
    );
  };

  return (
    <FlatList
      key={columns}
      className="flex-1 bg-background"
      data={OBRAS}
      keyExtractor={(item) => item.slug}
      numColumns={columns}
      columnWrapperStyle={columns > 1 ? { gap: space.inset } : undefined}
      renderItem={renderItem}
      ListHeaderComponent={<Header />}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: space.margin, paddingTop: pad.paddingTop, paddingBottom: pad.paddingBottom }}
    />
  );
}
