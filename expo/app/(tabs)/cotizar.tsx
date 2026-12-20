import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";

import { ChoiceRow } from "@/components/ChoiceRow";
import { SegmentedControl, Stepper } from "@/components/native";
import { ScreenTitle, SectionTitle } from "@/components/ScreenTitle";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { CONTACT } from "@/lib/contacto";
import { AREA_DEFAULT, AREA_MAX, AREA_MIN, LOGISTICS_ZONES, SYSTEMS, clampArea, formatUSD, quote, quoteMessage, type SystemId, type ZoneId } from "@/lib/cotizador";
import { readable } from "@/lib/layout";
import { openWhatsApp } from "@/lib/links";
import { useTabScreenPadding } from "@/lib/screen";
import { space } from "@/lib/theme";

const STORAGE_KEY = "sch.cotizacion.v1";
type Saved = { system: SystemId; category: Record<SystemId, string>; area: number; zone: ZoneId };
const INITIAL: Saved = { system: "woodframe", category: { woodframe: "rustica", tradicional: "esencial" }, area: AREA_DEFAULT, zone: "local" };

export default function CotizarScreen() {
  const pad = useTabScreenPadding();
  const toast = useToast();
  const [state, setState] = useState<Saved>(INITIAL);
  const [loaded, setLoaded] = useState(false);

  // La última cotización queda en este teléfono para retomarla.
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as Partial<Saved>;
        setState((prev) => ({
          system: saved.system === "tradicional" ? "tradicional" : "woodframe",
          category: { ...prev.category, ...saved.category },
          area: clampArea(Number(saved.area)),
          zone: LOGISTICS_ZONES.some((z) => z.id === saved.zone) ? (saved.zone as ZoneId) : "local",
        }));
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (loaded) void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
  }, [state, loaded]);

  const q = quote(state.system, state.category[state.system], state.area, state.zone);
  const categories = SYSTEMS[state.system].categories;

  const enviar = async () => {
    const opened = await openWhatsApp(quoteMessage(state.system, q));
    if (!opened) toast.show({ message: `No pudimos abrir WhatsApp. Escribinos al ${CONTACT.whatsappLabel}.` });
  };

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ ...readable, paddingHorizontal: space.margin, paddingTop: pad.paddingTop, paddingBottom: pad.paddingBottom }}
    >
      <ScreenTitle title="Cotizar" />

      <View className="pb-pause" accessibilityLabel={`Total estimado ${formatUSD(q.total)}`}>
        <Text className="text-[15px] leading-[20px] text-muted-foreground">Total estimado</Text>
        <View className="flex-row items-baseline gap-stack pt-inline">
          <Text className="text-[22px] font-semibold leading-[28px] text-muted-foreground">USD</Text>
          <Text className="text-[56px] font-extrabold leading-[66px] tracking-tighter text-foreground" style={{ fontVariant: ["tabular-nums"] }} adjustsFontSizeToFit numberOfLines={1}>
            {formatUSD(q.total).replace("USD ", "")}
          </Text>
        </View>
        <Text className="pt-inline text-[15px] leading-[20px] text-muted-foreground">
          {q.area} m² a {formatUSD(q.rate)} el m²{q.discount ? `, con ${q.discount}% de descuento por superficie` : ""}
        </Text>
        {q.surcharge > 0 ? (
          <Text className="pt-inline text-[15px] leading-[20px] text-muted-foreground">
            Incluye {formatUSD(q.surcharge)} de logística ({q.zone.percentage}%)
          </Text>
        ) : null}
      </View>

      <SegmentedControl
        options={[
          { label: SYSTEMS.woodframe.name, value: "woodframe" },
          { label: SYSTEMS.tradicional.name, value: "tradicional" },
        ]}
        value={state.system}
        onChange={(system) => setState((s) => ({ ...s, system }))}
      />

      <View className="mt-inset overflow-hidden rounded-card bg-card" accessibilityRole="radiogroup">
        {categories.map((category, i) => (
          <ChoiceRow
            key={category.id}
            title={category.name}
            detail={category.detail}
            trailing={`${formatUSD(category.price)}/m²`}
            selected={q.category.id === category.id}
            last={i === categories.length - 1}
            onPress={() => setState((s) => ({ ...s, category: { ...s.category, [s.system]: category.id } }))}
          />
        ))}
      </View>

      <View className="mt-group overflow-hidden rounded-card bg-card px-inset py-stack">
        <Stepper label="Superficie" value={state.area} min={AREA_MIN} max={AREA_MAX} step={5} format={(v) => `${v} m²`} onChange={(area) => setState((s) => ({ ...s, area: clampArea(area) }))} />
      </View>

      <View className="pt-group">
        <SectionTitle>¿Dónde queda la obra?</SectionTitle>
        <View className="overflow-hidden rounded-card bg-card" accessibilityRole="radiogroup">
          {LOGISTICS_ZONES.map((zone, i) => (
            <ChoiceRow
              key={zone.id}
              title={zone.label}
              detail={zone.places}
              trailing={zone.percentage ? `+${zone.percentage}%` : undefined}
              selected={state.zone === zone.id}
              last={i === LOGISTICS_ZONES.length - 1}
              onPress={() => setState((s) => ({ ...s, zone: zone.id }))}
            />
          ))}
        </View>
      </View>

      <View className="gap-item pt-group">
        <Button className="min-h-[52px]" onPress={enviar}>Enviar cotización por WhatsApp</Button>
        <Text className="text-center text-[13px] leading-[18px] text-muted-foreground">Valor estimativo. Presupuesto final a medida y sin cargo.</Text>
      </View>
    </ScrollView>
  );
}
