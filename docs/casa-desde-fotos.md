# Casa desde fotos

En el diseñador (`/disenar`), la pestaña **Desde fotos** recibe imágenes de una casa y arma un modelo parecido para seguir editando.
No es un relevamiento: las fotos no dicen medidas ni muestran lo que queda oculto, y la pantalla lo aclara en cada dato.

## Qué entrega

| Resultado                             | Quién lo hace                                                              | Qué se puede hacer con él                                                                                                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Casa editable**                     | GPT-6 Astra (OpenAI), por el AI Gateway de Lovable, que el proyecto ya usa | Es un diseño más: se cambian medidas, techo, aberturas, paredes y terminación, se cotiza, se guarda y se comparte                                                                                     |
| **Malla 3D de referencia** (opcional) | Meshy 7.5, API v2                                                          | Se ve al lado o en lugar de la casa, se gira, se escala y se baja en GLB. Es una sola pieza con la textura de las fotos: no se editan sus paredes, no entra en el precio y no se guarda con el diseño |
| **Aproximación con mis datos**        | Nadie: cuentas del propio sitio                                            | Arma una casa base con las medidas escritas, sin mirar las fotos. Está rotulada así en pantalla                                                                                                       |

Con una malla sola no alcanzaba: ningún generador consultado entrega paredes, puertas y techo por separado, que es lo que el diseñador
necesita para editar y cotizar. Por eso la IA de visión describe la casa y el sitio la dibuja con sus propias piezas.

## Qué falta para activarla

1. **Casa editable.** Usa `LOVABLE_API_KEY`, que administra Lovable: no hay que crear ninguna clave. El proyecto tiene que tener la IA
   de Lovable activa y con crédito. El consumo se ve en **More → AI** y el crédito, en **Workspace settings → Plans & credit usage**.
2. **Malla 3D.** Hace falta una cuenta de [Meshy](https://www.meshy.ai) con acceso a la API (plan Pro o superior).
   - Creá una clave en la cuenta de Meshy y ponele un tope mensual de créditos.
   - En Lovable: **More → Secrets → Add secret**, con el nombre `MESHY_API_KEY`
     ([guía de Lovable](https://docs.lovable.dev/features/secrets)). No la escribas en el código, en `.env` ni en el chat.
   - El sitio publicado la toma cuando publicás de nuevo. Sin la clave, esa parte avisa que no está activada y el resto funciona igual.
3. **Privacidad.** Revisá el apartado «Privacidad» de abajo antes de publicar.

### Variables del servidor

| Variable                                    | Para qué                                                | Si falta                                             |
| ------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------- |
| `LOVABLE_API_KEY`                           | Análisis de las fotos (la pone Lovable)                 | La pantalla avisa y ofrece la aproximación con datos |
| `MESHY_API_KEY`                             | Malla 3D                                                | La malla figura como no activada                     |
| `FOTOS_ANALISIS_POR_HORA`                   | Tope de análisis por hora en todo el sitio              | 40                                                   |
| `FOTOS_MALLAS_POR_HORA`                     | Tope de mallas por hora en todo el sitio                | 10                                                   |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Contar los pedidos (ya las usa `/api/public/consultas`) | No se genera nada: es preferible a un gasto sin tope |

`LOVABLE_AI_GATEWAY_URL` y `MESHY_API_URL` apuntan los pedidos a otro servidor y son solo para pruebas.

## Límites

- Hasta 8 fotos JPG, PNG o WebP de 20 MB; el lado menor, de 400 px o más. HEIC no: el navegador no lo abre en todos los equipos.
- Antes de salir del equipo, cada foto se achica a 1600 px, se endereza y se vuelve a guardar en JPG. Ahí se pierden los datos de la cámara,
  incluida la ubicación. El servidor vuelve a revisar cantidad, peso y formato por los primeros bytes.
- Por conexión: 8 análisis y 3 mallas por hora. Se cuentan con la función `registrar_intento_consulta` de la base
  (`drizzle/migrations/0000_create_consultas.sql`).
- La malla usa hasta 4 fachadas, con el frente primero. Se pide GLB, con unos 60.000 polígonos y textura de 2048 px. Se rechaza si pasa de 80 MB.
- El diseñador dibuja hasta 500 m² y 3 plantas, planta rectangular o en L, y techo de una caída, dos aguas o plano. Lo que no entra
  (cuatro aguas, balcones, garajes) figura en el informe.

## Costo

| Pedido   | Costo                                                                                                                                      | Fuente                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Análisis | GPT-6 Astra: US$ 10 por millón de tokens de entrada y US$ 50 de salida. Estimación propia, **sin medir**: entre 0,3 y 0,5 dólares por casa | [OpenAI](https://developers.openai.com/api/docs/models/gpt-6-astra.md) |
| Malla    | 30 créditos con textura de 2K                                                                                                              | [Meshy](https://docs.meshy.ai/api/pricing.md)                          |

El precio en dinero de los planes de Meshy no se pudo confirmar en su documentación: miralo en la cuenta antes de contratar.

**Cancelar.** En el análisis se corta la espera y también el pedido a la IA, pero lo que ya procesó se puede cobrar. En Cloudflare ese
corte necesita [fecha de compatibilidad 2026-11-17 o posterior](https://developers.cloudflare.com/changelog/post/2026-11-02-request-signal-default/)
(la compilación del proyecto pone la del día); el corte se comprobó en desarrollo, no en el alojamiento. Meshy no permite frenar una malla que ya empezó: si todavía está en espera se borra y
devuelve los créditos; si ya empezó, se cobra. La pantalla lo dice.

## Privacidad

- Las fotos viven en la memoria de la página. Pasan por el servidor sin guardarse ni registrarse, y no se publican en ninguna dirección:
  viajan dentro del pedido.
- **Lovable** conserva por defecto los pedidos y las respuestas de la IA durante 180 días, para resolver fallas y mejorar sus funciones
  («AI app context»), en los planes Free y Pro ([documentación](https://docs.lovable.dev/integrations/ai.md)). Conviene apagarlo si se van a
  recibir fotos de clientes: está en **More → Settings**, apartado **Publishing**.
- **Meshy** guarda los modelos 3 días ([documentación](https://docs.meshy.ai/api/v2/asset-retention.md)). No dice cuánto guarda las fotos, y su
  [política](https://www.meshy.ai/es/privacy-policy) permite usar una parte limitada de lo recibido para evaluar modelos. El sitio pide
  borrar la tarea apenas baja la malla o si se cancela. Si alguien cierra la página antes, queda hasta que vence.
- El navegador recibe el número de tarea firmado, así nadie puede usar el sitio para ver o borrar otros modelos de la cuenta.
- `src/config/legal.ts` ya cuenta todo esto en la política de privacidad. Si cambia el proveedor, hay que actualizarla.

## Qué precisión esperar

- **Con una sola foto del frente y sin medidas**, la forma general y las aberturas de ese lado se parecen; el fondo, los otros lados y el
  interior son supuestos, y la escala puede errar bastante.
- **Con los cuatro lados y el ancho real**, la escala queda atada a esa medida. Los tamaños de puertas y ventanas se llevan al catálogo del
  diseñador, así que no son los exactos.
- **El interior nunca se copia** de las fotos: es la distribución que propone el diseñador con esa cantidad de dormitorios y baños.
- La precisión real no está medida: hace falta probar con casas de medidas conocidas cuando las claves estén activas. OpenAI
  [advierte](https://developers.openai.com/api/docs/guides/images-vision) que la visión de sus modelos ubica y cuenta de forma aproximada.

El informe marca cada dato: **Lo diste vos**, **En las fotos**, **Estimado** (las medidas que dedujo la IA) o **Supuesto**.

## Por qué estos servicios

Consultado en diciembre de 2026, en la documentación oficial de cada uno.

|                       | GPT-6 Astra por Lovable                                | Meshy 7.5 (API v2)                 | Tripo H3.5              | Hunyuan 3D v3.6 (fal)      |
| --------------------- | ------------------------------------------------------ | ---------------------------------- | ----------------------- | -------------------------- |
| Entrega               | Datos con formato fijo, que el sitio convierte en casa | GLB con textura                    | GLB con textura         | GLB con textura            |
| Editable por partes   | Sí                                                     | No                                 | No                      | No                         |
| Varias vistas         | Sí                                                     | 1 a 4                              | Frente y al menos 2 más | Sí                         |
| Cómo recibe las fotos | Dentro del pedido                                      | Dentro del pedido o por enlace     | Subidas o por enlace    | Por enlace público a fal   |
| Costo                 | Ver arriba                                             | 30 créditos                        | 40 a 75 créditos        | US$ 1,70 con varias vistas |
| Cuenta nueva          | No                                                     | Sí                                 | Sí                      | Sí                         |
| Borrado               | Lo maneja Lovable                                      | Se puede pedir; vence a los 3 días | Vence a los 7 días      | No verificado              |

Se eligió Meshy para la malla porque recibe las fotos dentro del pedido (no hay que publicarlas), acepta de una a cuatro vistas y documenta
cómo borrar el resultado. Fuentes: [Meshy](https://docs.meshy.ai/en/api/v2/multi-image-to-3d),
[Tripo](https://developers.tripo3d.com/en/docs/generation-multiview-to-model/standard.md),
[Hunyuan en fal](https://fal.ai/models/hunyuan-3d/v3.6/image-to-3d/llms.txt).

## Dónde está cada cosa

| Archivo                                                                  | Qué hace                                                                               |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `src/config/fotosCasa.ts`                                                | Límites, vistas, datos opcionales, contrato de la respuesta de la IA y textos de error |
| `src/lib/fotos.ts`                                                       | Revisa y achica las fotos en el navegador                                              |
| `src/lib/casaDesdeFotos.functions.ts`                                    | Puntos de entrada del servidor                                                         |
| `src/lib/casaDesdeFotos.server.ts`                                       | Único lugar que habla con los servicios y lee las claves                               |
| `src/store/casaDesdeFotos.ts`                                            | Convierte el análisis en una casa del diseñador y arma el informe                      |
| `src/store/useFotosCasa.ts`                                              | Estado de la herramienta: fotos, análisis y malla                                      |
| `src/components/configurator/FotosCasa.tsx`                              | La pantalla                                                                            |
| `src/components/configurator/ReferenciaFotos.tsx`, `MallaReferencia.tsx` | Las fotos en el panel del 3D y la malla en la escena                                   |

Para cambiar de generador de mallas alcanza con `pedirMalla`, `leerTarea`, `bajarMalla` y `borrarMalla` en el servidor; la pantalla no cambia.
La API v1 de Meshy deja de funcionar el 15 de marzo de 2027; acá se usa la v2.
