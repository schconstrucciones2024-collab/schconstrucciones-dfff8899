# Video de la bienvenida

Sale del video de portada de https://emebepropiedades.com/ (`/video/01-costa-desde-el-aire.mp4`: 4K, 12,2 s, sin sonido, cinco
tomas), bajado el 26/12/2026. El dueño de SCH confirmó ese día que los videos son suyos y que tiene permiso para usarlos.

Lo que pidió:

- Sin la toma del palmar.
- En otro orden que en Emebe, para que no parezca el mismo video: punta, atardecer, rocas y pueblo.
- Un solo video con todas las tomas, como bienvenida, sin competir con la casa 3D de la portada.

Las tomas se funden una en otra y la última en la primera, así vuelve a empezar sin corte. Va un 25 % más lento que el original. Hay dos
encuadres: `bienvenida-ancho` para pantallas acostadas y `bienvenida-alto` para celulares, recortado de la imagen en 4K.

Para rehacerlo, con el original a mano:

```sh
tools/bienvenida/construir.sh original.mp4
```
