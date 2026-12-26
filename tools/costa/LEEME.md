# Tomas aéreas de la costa

`public/videos/` sale del video de portada de https://emebepropiedades.com/ (`/video/01-costa-desde-el-aire.mp4`,
4K, 12,2 s, sin sonido, cinco tomas), bajado el 26/12/2026. El dueño de SCH confirmó ese día que los videos son suyos
y que tiene permiso para usarlos.

Los textos y el segundo en que empieza cada toma están en `src/config/tomasAereas.ts`. Si se cambia el video, hay que
volver a poner un fotograma clave en cada corte:

```sh
K="-force_key_frames 0,2.636,5.239,7.5075,9.6763 -an -sn -dn -map 0:v:0 -map_metadata -1 -pix_fmt yuv420p -movflags +faststart"
ffmpeg -i original.mp4 -vf scale=1920:-2 -c:v libx264 -preset slow -crf 29 $K public/videos/punta-del-diablo.mp4
ffmpeg -i original.mp4 -vf scale=960:-2 -c:v libx264 -preset slow -crf 28 $K public/videos/punta-del-diablo-960.mp4
ffmpeg -i original.mp4 -frames:v 1 -vf scale=1280:-2 -c:v libwebp -quality 66 public/videos/punta-del-diablo.webp
# Miniaturas: segundos 1, 3.8, 6.3, 8.5 y 10.8
ffmpeg -ss 1 -i original.mp4 -frames:v 1 -vf scale=480:-2 -c:v libwebp -quality 74 public/videos/toma-1.webp
```
