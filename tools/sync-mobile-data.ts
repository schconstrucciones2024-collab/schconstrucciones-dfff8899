// Copia a la app móvil los textos de obras y servicios del sitio (única fuente: src/data). Correr: bun tools/sync-mobile-data.ts
import { writeFileSync } from "node:fs";
import { PROJECT_FACTS } from "../src/data/projectFacts";
import { SERVICE_GROUPS } from "../src/data/serviceCatalog";

writeFileSync("expo/lib/data/obras-facts.json", JSON.stringify(PROJECT_FACTS, null, 2) + "\n");
writeFileSync("expo/lib/data/servicios.json", JSON.stringify(SERVICE_GROUPS, null, 2) + "\n");
