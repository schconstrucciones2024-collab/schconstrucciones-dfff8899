# Imágenes fijas del diseñador 3D

`public/images/disenador/<terminación>.webp` (1440 × 1200) y `<terminación>-720.webp` son lo que se ve en lugar del visor cuando el
dispositivo no puede con el 3D (`src/components/configurator/VisorAlternativo.tsx`). Hay una por terminación: `rustica`, `moderna`,
`allwood`, `esencial` y `clasica`.

Son capturas del propio visor, con la casa con la que arranca cada terminación y el parrillero: no son fotos ni obras de SCH, y el
visor lo aclara. Los materiales y el paisaje son los de `tools/texturas/LEEME.md` y `tools/paisaje/LEEME.md`.

## Cómo rehacerlas

Conviene rehacerlas si cambian los materiales o la forma de las casas:

1. Abrí el diseñador en una compu con calidad **Alta** o **Ultra** y elegí la terminación, con el parrillero activado y el resto
   como viene.
2. Con el botón **Día y noche**, poné las 9:00: el sol da en el frente y deja el costado con menos luz.
3. Encuadrá la casa de tres cuartos, desde el frente y a la derecha, en la mitad de arriba de la imagen: abajo va el cartel.
4. Sacá la imagen con el botón de la cámara y guardala en WebP, en los dos tamaños, con el mismo nombre.
