import { SymbolView } from "expo-symbols";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

type Props = { title: string; detail?: string; trailing?: string; selected: boolean; last?: boolean; onPress: () => void };

/** Fila de una lista de opciones excluyentes: la elegida lleva la marca. */
export function ChoiceRow({ title, detail, trailing, selected, last, onPress }: Props) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={[title, trailing, detail].filter(Boolean).join(", ")}
      onPress={onPress}
      className="min-h-[60px] flex-row items-center gap-item pl-inset active:bg-secondary"
    >
      <View className="w-[24px] items-center">
        {selected ? <SymbolView {...symbolProps("checkmark")} size={20} tintColor={c.foreground} /> : null}
      </View>
      <View className={`min-h-[60px] flex-1 flex-row items-center gap-item py-item pr-inset ${last ? "" : "border-b-hairline border-border"}`}>
        <View className="flex-1 gap-[2px]">
          <Text className={`text-[17px] leading-[22px] text-foreground ${selected ? "font-semibold" : ""}`}>{title}</Text>
          {detail ? <Text className="text-[13px] leading-[18px] text-muted-foreground">{detail}</Text> : null}
        </View>
        {trailing ? <Text className="text-[15px] leading-[20px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{trailing}</Text> : null}
      </View>
    </Pressable>
  );
}
