import { LOGISTICS_ROWS } from "@/data/servicios";

/** Costo logístico por distancia. Los tramos y porcentajes salen del cotizador. */
export function LogisticsTable() {
  return (
    <table className="distancias">
      <caption className="sr-only">Costo logístico según la distancia desde Punta del Diablo</caption>
      <thead><tr className="rotulo text-muted-foreground"><th scope="col">Desde Punta del Diablo</th><th scope="col">Costo extra</th></tr></thead>
      <tbody>
        {LOGISTICS_ROWS.map((z) => (
          <tr key={z.id}>
            <th scope="row"><span className="titulo-4 block">{z.label}</span><span className="mt-1 block font-normal text-muted-foreground">{z.places}</span></th>
            <td className="titulo-2 cifras whitespace-nowrap">{z.max} %</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
