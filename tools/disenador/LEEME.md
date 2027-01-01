# Imágenes fijas del diseñador 3D

## Cuando no hay 3D

`public/images/disenador/<terminación>.webp` (1440 × 1200) y `<terminación>-720.webp` son lo que se ve en lugar del visor cuando el
dispositivo no puede con el 3D (`src/components/configurator/VisorAlternativo.tsx`). Hay una por terminación: `rustica`, `moderna`,
`allwood`, `esencial` y `clasica`.

Son capturas del propio visor, con la casa con la que arranca cada terminación y el parrillero: no son fotos ni obras de SCH, y el
visor lo aclara. Los materiales y el paisaje son los de `tools/texturas/LEEME.md` y `tools/paisaje/LEEME.md`.

## Cómo rehacerlas

Conviene rehacerlas si cambian los materiales, la luz, el cielo o la forma de las casas (las últimas son de enero de 2027, con las nubes
volumétricas y la luz que rebota):

1. Abrí el diseñador en una compu con calidad **Alta** o **Ultra** y elegí la terminación, con el parrillero activado y el resto
   como viene.
2. Con el botón **Día y noche**, poné las 9:00: el sol da en el frente y deja el costado con menos luz.
3. Encuadrá la casa de tres cuartos, desde el frente y a la derecha, en la mitad de arriba de la imagen: abajo va el cartel.
4. Esperá a que terminen de aparecer las nubes y la luz de la casa (unos segundos después de cada cambio).
5. Sacá la imagen con el botón de la cámara y guardala en WebP, en los dos tamaños, con el mismo nombre.

Para repetir el mismo encuadre: cámara en 13,67 · 2,36 · 17,83, mirando a 5,95 · 1,75 · 8,66, con un ángulo de 31,9°, la casa de 48 m² y el
parrillero de ladrillo a la izquierda.

## Las cinco vistas de la home y los interiores del cotizador

`vista-{fuera,dentro,corte,planta,noche}.webp` (1920 × 1080, y `-960`) son las de la sección «Armá tu casa en pantalla» de la home;
`-vertical` (900 × 1200) es otra toma de lo mismo para el celular parado. `interior-{rustica,moderna,allwood}.webp` (720 × 600) son las
de las opciones woodframe del cotizador: por fuera las tres son iguales, lo que cambia es el interior.

Todas salen del mismo diseño de ejemplo, en calidad **Alta**, con paisaje y suelo claro, a las 15:00 (la de noche, a las 20:20):

- Woodframe Allwood de 60 m², una planta, con la distribución que propone el diseñador.
- Deck Esencial de 6,9 × 3 m, sin techo, y parrillero de ladrillo visto a la derecha.
- Una ventana grande y una mediana sumadas en el costado izquierdo (muro `edge-3`, a −2,1 m y 2,5 m del centro).

| Vista | Cámara (x, y, z) | Mira a | Ángulo | En vertical |
| --- | --- | --- | --- | --- |
| Por fuera y de noche | −11,5 · 2,5 · 13,5 | 0,35 · 1,75 · 1 | 34° | −13,6 · 2,9 · 16 → 0,55 · 1,9 · 1, 53° |
| Por dentro | 3,05 · 2,72 · 0,25 | −1,9 · 0,95 · 3,4 | 48° | → −1,6 · 0,8 · 3,9, 63° |
| En corte | −10,4 · 14,2 · 14,6 | 0,5 · 0,75 · 1,35 | 32,5° | → 0,5 · 0,2 · 1,5, 53° |
| En planta | la del botón Planta, centrada en z = 1,55 | | | 15,2 m de alto (vertical: 15,6) |
| Interiores del cotizador | 3,05 · 2,72 · 0,25 | −1,75 · 0,93 · 3,55 | 54° | |

## Las imágenes de los entornos

`entorno-{claro,pradera,costa,punta,monte}.webp` (1440 × 960), `-720` y `-288` son las miniaturas del selector de entornos
(`EntornoToolbar.tsx`) y lo que se puede mirar cuando no hay 3D (`VisorAlternativo.tsx`). `entorno-liso-288.webp` es la del terreno
liso, que solo va en el selector. Las rutas las arma `fotoDeEntorno` en `src/config/escenarios.ts`.

Salen del mismo diseño de ejemplo de arriba, con el deck y el parrillero y sin las dos ventanas del costado, en calidad **Alta** y con un
ángulo de 42°. El entorno de Punta del Diablo es una interpretación: no copia una foto ni un lugar puntual.

| Entorno | Hora | Cámara (x, y, z) | Mira a |
| --- | --- | --- | --- |
| Claro | 9:30 | −12,5 · 2,3 · 20 | 1,6 · 2 · 0 |
| Terreno liso | 9:30 | la misma, con el paisaje apagado | |
| Pradera y monte | 10:30 | la misma | |
| Costa | 10:30 | −7,2 · 4,7 · 22,5 | −4,6 · 1,9 · −6 |
| Punta del Diablo | 10:30 | −13 · 6,8 · 17,7 (la del botón **Cámara**, «Con el mar de fondo») | −0,4 · 2,2 · −0,3 |
