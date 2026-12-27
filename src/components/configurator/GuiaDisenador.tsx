import { VOLUME_TIERS } from "@/config/tradicional";
import { Reveal } from "@/lib/motion";

/** Desde qué superficie baja el precio por m² en construcción tradicional (config/tradicional.ts). */
const DESCUENTO_DESDE = Math.min(...VOLUME_TIERS.map((t) => t.from));

const STEPS: { title: string; text: string }[] = [
  {
    title: "Elegí cómo querés construir",
    text: `Woodframe (paneles de madera curada, sobre pilotes, obra seca y rápida) o Tradicional (mampostería con revoque, sobre platea de hormigón armado). En Tradicional, desde ${DESCUENTO_DESDE} m² el precio por m² baja solo.`,
  },
  {
    title: "Definí la casa en el panel",
    text: "Metros cuadrados, cantidad de plantas (de 1 a 3), fundación, terminación, techo, aberturas y, si querés, extras opcionales: un deck con o sin techo (línea Esencial o Premium) y la pintura, con el color que elijas. Todo se actualiza en el momento.",
  },
  {
    title: "Armá la distribución",
    text: "Elegí una de las distribuciones ya armadas, o dibujá vos la forma exterior, las paredes interiores, las puertas y ventanas, la escalera y los muebles. Con «Dibujar plano» lo hacés sobre un plano en medidas reales.",
  },
  {
    title: "Recorrela y consultá",
    text: "Miralá desde afuera, por dentro, en corte, en planta o en recorrido. Guardá una imagen en 4K o un video, compartí tu diseño con un link y mandale el resumen a SCH por WhatsApp. Tu diseño se guarda solo en este dispositivo: podés salir y volver para seguir donde lo dejaste.",
  },
];

const CAN: string[] = [
  "Diseñar casas de hasta 500 m² y 3 plantas",
  "Elegir entre distribuciones ya armadas",
  "Dibujar tu propio plano en medidas reales y verlo en 3D",
  "Subir fotos de una casa y armar un modelo aproximado para seguir editando",
  "Guardar tus diseños con un nombre en «Mis diseños» y abrirlos, modificarlos o borrarlos cuando quieras",
  "Cambiar el día y la noche, la hora del sol y el entorno",
  "Ver los materiales y terminaciones de cada sistema",
  "Elegir el deck en línea Esencial (accesible) o Premium y ver en 3D la diferencia de calidad",
  "Probar el render en calidad Económico, Alto o Ultra",
  "Elegir los extras opcionales: pintura de las paredes en el color que quieras (1, 2 o 3 manos) y verla en 3D",
  "Ver los metros cuadrados y la inversión estimada mientras diseñás, con la bonificación por superficie en construcción tradicional",
];

/** Qué es el diseñador, cómo se usa y qué se puede hacer. Va debajo de la herramienta, siempre a la vista. */
export function GuiaDisenador() {
  return (
    <section id="guia" data-tema="papel" aria-labelledby="guia-title" className="aire">
      <div className="lienzo">
        <div className="grid items-end gap-x-16 gap-y-6 lg:grid-cols-12">
          <Reveal as="h2" id="guia-title" className="titulo-1 lg:col-span-5">
            Cómo se usa
          </Reveal>
          <Reveal as="p" delay={120} className="bajada lg:col-span-7">
            Es una herramienta para armar tu casa en pantalla antes de construirla. Mientras diseñás
            ves los metros cuadrados y una inversión estimada; cuando te guste, se la mandás a SCH
            por WhatsApp y te hacemos el presupuesto final a medida y sin cargo.
          </Reveal>
        </div>
        <ol className="guia-pasos">
          {STEPS.map((paso, i) => (
            <Reveal as="li" key={paso.title} delay={i * 90}>
              <b aria-hidden="true" className="cifras">
                {i + 1}
              </b>
              <h3 className="titulo-4">{paso.title}</h3>
              <p>{paso.text}</p>
            </Reveal>
          ))}
        </ol>
        <div className="mt-16 grid gap-x-16 gap-y-8 lg:mt-24 lg:grid-cols-12">
          <h3 className="titulo-3 lg:col-span-4">Lo que podés hacer</h3>
          <ul className="grid gap-x-12 sm:grid-cols-2 lg:col-span-8">
            {CAN.map((texto) => (
              <li key={texto} className="border-t border-border py-4">
                {texto}
              </li>
            ))}
          </ul>
        </div>
        <p className="rotulo mt-10 text-tenue">
          Los valores son estimativos. Para cualquier duda, escribinos y lo vemos juntos.
        </p>
      </div>
    </section>
  );
}
