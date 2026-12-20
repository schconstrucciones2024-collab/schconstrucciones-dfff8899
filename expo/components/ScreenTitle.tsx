import { View } from "react-native";

import { Text } from "@/components/ui/Text";

export function ScreenTitle({ title, caption }: { title: string; caption?: string }) {
  return (
    <View className="gap-inline pb-group">
      <Text accessibilityRole="header" className="text-[34px] font-extrabold leading-[41px] tracking-tight text-foreground">
        {title}
      </Text>
      {caption ? <Text className="text-[15px] leading-[20px] text-muted-foreground">{caption}</Text> : null}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="pb-item text-[22px] font-bold leading-[28px] text-foreground">
      {children}
    </Text>
  );
}
