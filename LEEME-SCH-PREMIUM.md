# SCH Construcciones · guía del sitio

La web de SCH: TanStack Start, React 19, Tailwind 4 y Three.js, conectada a Lovable. Esta guía cuenta qué hay, dónde está cada cosa y
cómo cambiarla sin romper el resto. Las reglas del código están en `AGENTS.md`.

## Cómo correrlo

Hace falta Node 20 o superior y [Bun](https://bun.sh).

```sh
bun install          # instala lo que dice bun.lock
bun run dev          # desarrollo
bun run build        # versión final
bun run test         # tests (vitest)
```

## La idea: capa por capa

SCH dice que construye confianza, y la web lo muestra dejando ver lo que hay adentro. Todo sale de ahí: la casa de la portada que se
arma mientras bajás, los titulares cortados como tablas de la misma medida, las obras detrás de una pared de tablas y la pared 3D que
se abre capa por capa.

| Página | Qué tiene |
| --- | --- |
| `/` | Portada, Bienvenida, Nosotros, Sistemas constructivos, Servicios, Pilares, Obras, Proceso, entradas al diseñador y al cotizador, Redes, Preguntas y Contacto |
| `/disenar` | El diseñador 3D, el plano 1:1 y la casa desde fotos (cómo activarla: `docs/casa-desde-fotos.md`) |
| `/cotizar` | El cotizador completo. Se puede abrir ya cargado: `/cotizar?sistema=tradicional&m2=60` |
| `/woodframe`, `/construccion-tradicional`, `/mobiliario` | Las tres páginas de servicios, con el mismo armado |
| `/proyectos/<obra>` | Una página por cada una de las 12 obras |
| `/aviso-legal`, `/privacidad` | Textos legales |

Los enlaces de antes siguen andando: `/#disenar` y `/#cotizar` llevan a las entradas de la home, y los diseños compartidos como
`/?design=…` abren el diseñador con la casa cargada.

## Sistema de diseño (`src/styles.css`)

- **Color**: sale del logo. El negro del medallón se abre en una escala de negros, carbones y grises de obra; los claros son cálidos y hay
  un solo acento, el latón, que es el dorado del logo sin brillo. Cada sección elige su superficie con `data-tema`: `noche`, `carbon`,
  `claro` o `papel`. Los componentes usan `--primary`, `--foreground` y compañía, que cambian con la superficie; no hace falta escribir
  colores a mano. Para qué sirve cada uno está explicado al principio de `src/styles.css`. Lo que se dibuja sin CSS (el 3D, los planos y
  las fotos que se descargan) toma los mismos colores de `src/config/marca.ts`. `marca.test.ts` avisa si dejan de coincidir, si algo pierde
  contraste o si aparece un color suelto.
- **Letra**: una sola familia, Saira, variable en peso y en ancho. `Titular` (`src/components/sitio/Titular.tsx`) estira o angosta cada
  renglón para que todos midan lo mismo. La cuenta se hace al armar la página, con una tabla de anchos, así el texto no salta al cargar.
  Cómo rehacer la fuente: `tools/tipografia/LEEME.md`.
- **Piezas compartidas** (`src/components/sitio/`): botones, titulares, fotos, avisos, correo copiable y el resguardo de lo que puede
  fallar. Las clases `lienzo`, `aire`, `titulo-1` a `titulo-4`, `bajada`, `rotulo` y `cifras` cubren casi toda la composición.
- **Movimiento** (`src/lib/motion.tsx`): solo mueve o funde, sin librerías. Con "reducir movimiento" activado en el equipo todo aparece
  directo, y sin JavaScript el contenido se ve igual.

## Portada

Son 37 cuadros acostados (3,3 MB) y 31 parados (1,3 MB), dibujados con Blender, que pasan según cuánto bajaste
(`src/components/portada/`). El cielo y las nubes salen del mismo código que los del diseñador 3D, y las maderas, placas, ladrillos y
chapa son sus materiales. Van en AVIF; los navegadores que no lo abren reciben la mitad de los cuadros en WebP. Cada pantalla baja solo
los suyos, y recién cuando la página ya cargó. Con movimiento reducido o con ahorro de datos se ven las etapas como imágenes fijas, con
un botón para cada una. **La casa es un modelo ilustrativo, no una obra de SCH**, y está aclarado en pantalla.
Para rehacerla: `tools/portada/LEEME.md`.

La primera y la última pantalla van en capas: atrás el cielo y los árboles del fondo, en el medio las letras y adelante la casa. Con el
mouse la capa de atrás y las letras se corren apenas.

El titular, la casa y los textos no se pisan en ningún tamaño de pantalla. `portada.css` los acomoda de abajo hacia arriba: primero el
texto (`--bloque`), después la casa apoyada encima y el titular en lo que queda hasta la cabecera. En el celular cuenta el alto con la
barra del navegador a la vista. Si se suma un renglón o un botón, hay que agrandar `--bloque`; donde no hay cielo para las letras, el
titular va como texto al lado del botón.

## Bienvenida

Apenas termina la casa de la portada, una sala a oscuras se abre a Punta del Diablo (`src/components/home/Bienvenida.tsx`): un solo
video de diez segundos, sin sonido, con cuatro tomas aéreas que se funden una en otra y vuelven a empezar sin corte. La ventana empieza
como una franja de cine y crece con el scroll hasta llenar la pantalla. Cada toma tiene su nombre, su avance y un botón para ir a ella
(`src/config/bienvenida.ts`). Pesa 3,2 MB en computadora y 1,7 MB en celular, que tiene su propio encuadre vertical, y se descarga recién
al acercarse. Se puede pausar; con movimiento reducido o con ahorro de datos queda la imagen fija hasta que la persona lo pone en
marcha. Para rehacerlo: `tools/bienvenida/LEEME.md`.

## Obras

Los nombres, años y fichas son los reales (`src/data/projects.ts`, `projectFacts.ts` y `projectStories.ts`). Las fotos de la pared y de
cada página son las mismas de los afiches, sin el texto encima (`tools/obras/recortes.py`); los afiches originales están completos en
la galería de cada obra.

**Agregar una obra:**

1. La portada va a `public/images/` en dos tamaños: `portada-nombre.webp` (1600 px de ancho) y `portada-nombre-800.webp`.
2. La foto sin texto va a `public/images/obras/<obra>.webp` y `<obra>-800.webp`.
3. Se suma la entrada en `src/data/projects.ts`, sus datos en `projectFacts.ts` y el tamaño de la foto en `projectStories.ts`. Los tests
   avisan si falta algo.

## Sistemas constructivos

La pared por capas de la home y de las páginas de servicios (`src/components/sistemas/`) se arma con `src/lib/wallModel.ts`. Con 3D la
muestra `WallViewer`; en un equipo sin 3D, `ParedPlana` dibuja el mismo modelo en 2D, con las mismas capas, vistas y controles.
La luz, el piso y el fondo están en `Estudio.tsx`, y los efectos, que son los del diseñador, en `CineDePared.tsx`: en un equipo modesto,
o si va lento, el visor sigue sin ellos.

Las fichas explican qué es cada capa y para qué sirve. **No dan espesores, resistencias ni prestaciones térmicas**, porque SCH no las
definió.

## Diseñador 3D (`src/components/configurator/`)

- **Entornos**: claro, pradera, costa, Punta del Diablo y monte, más el terreno liso. Son paisajes 3D para recorrer, con hora del día
  y noche. El de Punta del Diablo recrea el carácter de esa costa (la ensenada, el granito, los médanos y el pueblo de pescadores) y se
  camina de la playa a las calles: no es una réplica ni ubica la casa en un lugar real. Los datos de cada uno están en
  `src/config/escenarios.ts`; los recursos, sus licencias y qué se tomó del lugar, en `tools/paisaje/LEEME.md`.
- **Caminar**: se entra desde **Cámara**. Con teclado, W A S D o las flechas para andar, Mayúsculas para ir más rápido, E para abrir y
  cerrar, y Escape para salir. Con mouse o dedo, arrastrar mira alrededor, tocar el piso camina hasta ahí y tocar una puerta o una ventana
  la abre. En el celular hay además una palanca.
- **Choques**: paredes, aberturas, barandas, escaleras, muebles, pilotes, árboles, rocas y las casas del pueblo frenan a quien camina. Los sólidos salen de la
  misma geometría que se dibuja (`mundoDePaseo.ts`), así que cualquier casa nueva choca bien sin cargar nada a mano. Un test camina hasta
  cada ambiente de cada planta del catálogo.
- **Aberturas**: cómo abre cada una (batiente, corrediza, banderola, plegable) está en `src/lib/aberturas.ts`.
- **Calidad**: Económico, Alto o Ultra según el equipo, con ajuste automático si el visor va lento. Se cambia en **Visualización**.
- **Imagen y video**: captura de hasta 4K y grabación del recorrido, con el logo de SCH. Si el equipo no llega a 4K, avisa qué tamaño
  logró.
- **Sin 3D**: se ve una imagen de la terminación o del entorno elegido y el plano sigue funcionando (`VisorAlternativo.tsx`,
  `tools/disenador/LEEME.md`).

## Precios

Las tarifas, los límites de superficie y la logística están **solo** en `src/lib/cotizador.ts`, con sus tests. El cotizador, las páginas
de servicios, el diseñador y las preguntas frecuentes leen de ahí. El rediseño no cambió ningún precio, fórmula ni regla.

La app del celular (`expo/`) tiene su copia: después de cambiar precios u obras hay que correr `bun tools/sync-mobile-data.ts`.

## Imágenes y recursos

- Las fotos van en WebP y en dos tamaños (`nombre.webp` y `nombre-800.webp`); `src/lib/img.ts` arma el resto.
- Las tomas aéreas de Punta del Diablo de la bienvenida salen de la portada de emebepropiedades.com. El dueño de SCH confirmó que son
  suyas (`tools/bienvenida/LEEME.md`).
- Las fotos y los textos de las obras son de SCH. Todo lo que no es de SCH tiene licencia libre y está anotado:

| Recurso | Licencia | Detalle |
| --- | --- | --- |
| Letra Saira | SIL Open Font License 1.1 | `tools/tipografia/LEEME.md`, `public/fuentes-licencia.txt` |
| Portada e ilustraciones de servicios: arena, piedras, pastos, pinos, matas y algunos muebles | CC0 (Poly Haven) | `tools/portada/LEEME.md` |
| Materiales del 3D | CC0 (Poly Haven y ambientCG) | `tools/texturas/LEEME.md` |
| Paisajes del 3D | CC0 (Poly Haven) | `tools/paisaje/LEEME.md` |

## Qué falta de SCH

Con esto se puede reemplazar lo ilustrado por lo real:

- Fotos de las obras sin el texto del afiche, en buena resolución. Si es posible, también de noche y por dentro.
- Fotos de una casa woodframe en obra, por etapas: base, estructura, placas, aislación y revestimiento.
- Fotos de muebles hechos por SCH: hoy la página de mobiliario usa una ilustración.
- Fotos del equipo y del taller, con permiso de quienes aparecen.
- Espesores y prestaciones de cada capa, si se quieren publicar.
- Medidas de aberturas, cenefas, esquineros, aleros y pilotes, y fotos de los parrilleros y del fenólico.
- Fotos de las rocas, los pastos y los árboles de la zona, para ajustar los paisajes del diseñador.

## Para tener en cuenta

- `SITE_URL` (`src/data/servicios.ts`) es `https://schconstrucciones.lovable.app`. De ahí salen las direcciones canónicas y las imágenes
  para compartir: si cambia el dominio, se cambia ahí.
- El formulario de contacto **no manda datos a ningún servidor**: arma el mensaje y abre WhatsApp para que lo envíe la persona.
- La app del celular abre el diseñador con `/#disenar`, que llega a la entrada de la home. Cuando este sitio esté publicado conviene
  apuntarla a `/disenar` (`expo/app/(tabs)/servicios.tsx`), así se ahorra un paso.
- No hay claves ni contraseñas en el código.
- El 3D se revisó en un equipo sin placa de video y con un celular emulado. Antes de publicar conviene abrirlo en una compu y en un
  celular reales para ver con qué fluidez se mueve.
