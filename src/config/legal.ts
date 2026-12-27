/**
 * Derechos de autor, aviso legal y política de privacidad: una sola fuente para el pie, las dos páginas legales,
 * los metadatos (`copyright`) y los datos estructurados de cada obra. Sin imports: la raíz del sitio la usa en el `<head>`.
 *
 * Los textos describen lo que el sitio hace de verdad (por ejemplo, que el formulario no envía datos a ningún servidor:
 * arma el mensaje y abre WhatsApp). Si el sitio cambia (se activa Google Analytics, se suma un formulario con servidor,
 * se vuelve a cargar algo de terceros), hay que actualizar este archivo y `LEGAL_UPDATED`.
 */
export const COPYRIGHT_HOLDER = "SCH Construcciones";
/** Fecha de la última revisión de los textos legales. */
export const LEGAL_UPDATED = "26 de diciembre de 2026";

export const copyrightYear = (): number => new Date().getFullYear();
export const copyrightNotice = (year: number = copyrightYear()): string => `© ${year} ${COPYRIGHT_HOLDER}. Todos los derechos reservados.`;

export type LegalContact = { address: string; email: string; whatsappLabel: string };
export type LegalBlock = { title: string; paragraphs?: string[]; items?: string[] };

export const LEGAL_PAGES = {
  privacidad: {
    path: "/privacidad",
    title: "Política de privacidad",
    metaTitle: "Política de privacidad | SCH Construcciones",
    description: "Qué datos recibe SCH Construcciones a través de este sitio, para qué los usa y cómo ejercer tus derechos.",
    intro: "Te contamos de forma simple qué datos recibimos cuando usás este sitio, para qué los usamos y qué podés pedirnos.",
  },
  avisoLegal: {
    path: "/aviso-legal",
    title: "Aviso legal y derechos de autor",
    metaTitle: "Aviso legal y derechos de autor | SCH Construcciones",
    description: "Titular del sitio, derechos de autor y condiciones de uso de los contenidos de SCH Construcciones.",
    intro: "Todo lo que ves en este sitio fue creado para SCH Construcciones. Acá están las reglas para usarlo y cómo pedirnos autorización.",
  },
} as const;

export function privacySections(c: LegalContact): LegalBlock[] {
  return [
    {
      title: "Quién es responsable",
      paragraphs: [`${COPYRIGHT_HOLDER} es responsable del tratamiento de los datos que nos dejás a través de este sitio. Domicilio: ${c.address}. Contacto: ${c.email} · WhatsApp ${c.whatsappLabel}.`],
    },
    {
      title: "Qué datos recibimos y cómo",
      items: [
        "Formulario de contacto: nombre, teléfono, tipo de proyecto, ubicación de la obra y, si querés, una descripción. El formulario no envía esos datos a ningún servidor: arma un mensaje y abre WhatsApp. Recién lo recibimos cuando lo enviás desde WhatsApp.",
        "WhatsApp y correo: lo que nos escribas y tu número o tu dirección de correo. Al escribirnos por WhatsApp, esa conversación también se rige por las condiciones de WhatsApp.",
        "Diseñador 3D y cotizador: los cálculos se hacen en tu dispositivo. El diseñador guarda en el almacenamiento local de tu navegador el diseño que armás, los diseños a los que les pongas nombre en «Mis diseños» y tu plano, para que no los pierdas si salís y volvés, y recuerda si cerraste su introducción. Eso no se sube a nuestros servidores, solo está en este navegador y lo podés borrar desde los ajustes de tu navegador.",
        "Enlaces para compartir un diseño: llevan el diseño dentro del propio enlace. Quien tenga el enlace puede verlo; compartilo solo con quien quieras.",
        "Asistente de escaleras: si lo usás, el diseño (medidas, muros, muebles y escaleras) y el pedido que escribas se envían a un servicio de inteligencia artificial para generar la sugerencia. No enviamos tus datos de contacto; evitá escribir datos personales en el pedido.",
        "Casas desde fotos: las fotos que elijas y los datos de la casa que escribas se quedan en tu navegador hasta que tocás el botón para generar. En ese momento se envían a servicios de inteligencia artificial: OpenAI, a través de Lovable, para reconocer la casa; y Meshy, solo si pedís la malla 3D. Antes de enviarlas las achicamos y les quitamos los datos de la cámara, como la ubicación. Este sitio no guarda las fotos ni las publica. Esos servicios están fuera de Uruguay y se rigen por sus propias políticas: Lovable puede conservar los pedidos y las respuestas hasta 180 días para resolver fallas y mejorar sus funciones de inteligencia artificial, y Meshy puede usar una parte limitada de lo que recibe para evaluar sus modelos. Cuando la malla llega a tu equipo, o si cancelás, pedimos a Meshy que la borre mientras la página siga abierta. Para limitar el abuso contamos los pedidos por hora con un código derivado de tu dirección IP, no con la dirección. Subí solo fotos que tengas derecho a usar y evitá que se vean personas o matrículas.",
        "Estadísticas: podemos usar Google Analytics, con la dirección IP anonimizada, para medir de forma agregada qué secciones se visitan y cuántos toques recibe cada botón de contacto. No se envían nombres, teléfonos ni el contenido de tus mensajes. Cuando esté activo, Google puede usar cookies para esa medición.",
        "Alojamiento: el sitio, con sus tipografías, está alojado en la plataforma Lovable. Como en cualquier sitio, el servicio de alojamiento puede registrar datos técnicos (dirección IP, navegador, fecha y hora) para que funcione y por seguridad.",
      ],
    },
    {
      title: "Para qué los usamos",
      paragraphs: ["Para responder tu consulta, armar tu presupuesto y coordinar la obra si decidís avanzar. No vendemos tus datos ni los usamos para publicidad de terceros."],
    },
    {
      title: "Cuánto tiempo los conservamos",
      paragraphs: ["El tiempo necesario para atender tu consulta y, si hay obra, mientras dure la relación con SCH y lo que pidan las obligaciones legales. Si querés que borremos tus datos, pedinoslo."],
    },
    {
      title: "Cookies y almacenamiento en tu navegador",
      paragraphs: ["Este sitio no usa cookies de publicidad ni de seguimiento propias. Usa el almacenamiento local de tu navegador solo para guardar tus diseños y las preferencias del diseñador que se explican arriba."],
    },
    {
      title: "Tus derechos",
      paragraphs: [
        `Según la Ley N.º 18.331 de Protección de Datos Personales de Uruguay, podés pedirnos acceso a tus datos, y que los rectifiquemos, actualicemos o eliminemos. Escribinos a ${c.email} y te respondemos.`,
        "También podés presentar un reclamo ante la Unidad Reguladora y de Control de Datos Personales (URCDP).",
      ],
    },
    { title: "Cambios", paragraphs: [`Si cambiamos esta política, publicamos la nueva versión en esta página. Última actualización: ${LEGAL_UPDATED}.`] },
  ];
}

export function legalSections(c: LegalContact, year: number = copyrightYear()): LegalBlock[] {
  return [
    {
      title: "Titular del sitio",
      paragraphs: [`Este sitio es de ${COPYRIGHT_HOLDER}, con domicilio en ${c.address}. Contacto: ${c.email} · WhatsApp ${c.whatsappLabel}.`],
    },
    {
      title: "Derechos de autor",
      paragraphs: [
        copyrightNotice(year),
        "Los textos, las fotografías de las obras, los planos, las ilustraciones, los logotipos y la marca «SCH Construcciones», el diseño gráfico del sitio, su estructura y su código, las texturas y los modelos 3D, el diseñador de viviendas y el cotizador pertenecen a SCH Construcciones o se usan con autorización de sus titulares. Están protegidos por la legislación uruguaya de derechos de autor (Ley N.º 9.739 y sus modificaciones) y por los tratados internacionales.",
      ],
    },
    {
      title: "Qué podés hacer",
      items: [
        "Navegar el sitio y usar el cotizador y el diseñador 3D para tu proyecto.",
        "Compartir los enlaces del sitio y de cada obra, por ejemplo con los botones de compartir.",
        "Citar fragmentos breves con mención de SCH Construcciones y un enlace a esta web.",
      ],
    },
    {
      title: "Qué no se puede hacer sin autorización escrita",
      items: [
        "Copiar, reproducir, descargar de forma masiva, distribuir, comunicar públicamente o modificar los textos, las fotos, los planos, los logotipos o el diseño del sitio.",
        "Usar las fotos de nuestras obras, nuestro nombre o nuestro logo en otros sitios, redes, avisos, folletos o presupuestos, ni presentar esas obras como propias.",
        "Copiar o clonar el sitio, su código, el diseñador 3D o el cotizador, ni hacer ingeniería inversa.",
        "Extraer contenido con programas automáticos (scraping, rastreo masivo o minería de datos), salvo los buscadores y asistentes de IA que este sitio permite en su archivo robots.txt para encontrarlo y citarlo.",
        "Usar el contenido para entrenar, ajustar o alimentar sistemas de inteligencia artificial, salvo lo que este sitio permite expresamente en su archivo robots.txt.",
      ],
    },
    {
      title: "Cómo pedir autorización",
      paragraphs: [`Si querés usar algún contenido, escribinos a ${c.email} o por WhatsApp al ${c.whatsappLabel} y contanos qué querés usar y para qué.`],
    },
    {
      title: "Uso no autorizado",
      paragraphs: ["Ante un uso no autorizado, SCH Construcciones puede pedir que se retire el contenido y reclamar por las vías legales que correspondan."],
    },
    {
      title: "Información orientativa",
      paragraphs: ["Los precios por m², los plazos, las superficies y las simulaciones del cotizador y del diseñador 3D son orientativos. El presupuesto definitivo se confirma por escrito con SCH Construcciones según el proyecto, el terreno y las condiciones de la obra."],
    },
    {
      title: "Enlaces a otros sitios",
      paragraphs: ["Este sitio enlaza a redes sociales y a WhatsApp, que son de terceros y tienen sus propias condiciones y políticas de privacidad."],
    },
    { title: "Cambios", paragraphs: [`Podemos actualizar este aviso. Última actualización: ${LEGAL_UPDATED}.`] },
  ];
}
