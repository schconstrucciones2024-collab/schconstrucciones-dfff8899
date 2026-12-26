# Tomas aéreas de la costa

`public/videos/` sale del video de portada de https://emebepropiedades.com/ (`/video/01-costa-desde-el-aire.mp4`,
4K, 12,2 s, sin sonido, cinco tomas), bajado el 26/12/2026. El dueño de SCH confirmó ese día que los videos son suyos
y que tiene permiso para usarlos.

A pedido suyo no se usa la toma del palmar (fotogramas 225 a 289 del original) y las otras cuatro van en otro orden, para
que no parezca el mismo video: punta, atardecer, rocas y pueblo. Ningún corte coincide con los del original.

Los textos y el segundo en que empieza cada toma están en `src/config/tomasAereas.ts`. Si se cambia el video, hay que
volver a poner un fotograma clave en cada corte:

```sh
C="-an -sn -dn -map_metadata -1 -pix_fmt yuv420p -movflags +faststart -force_key_frames 0,2.56,5.16,7.8 -c:v libx264 -preset slow"
ffmpeg -i original.mp4 -i original.mp4 -i original.mp4 -i original.mp4 -filter_complex "
[0:v:0]trim=start_frame=290,setpts=PTS-STARTPTS[punta];
[1:v:0]trim=start_frame=79:end_frame=157,setpts=PTS-STARTPTS[atardecer];
[2:v:0]trim=end_frame=79,setpts=PTS-STARTPTS[rocas];
[3:v:0]trim=start_frame=157:end_frame=225,setpts=PTS-STARTPTS[pueblo];
[punta][atardecer][rocas][pueblo]concat=n=4,split[a][b];[a]scale=1920:-2[grande];[b]scale=960:-2[chico]" \
  -map "[grande]" $C -crf 29 -refs 4 -level 4.1 public/videos/punta-del-diablo.mp4 \
  -map "[chico]" $C -crf 28 public/videos/punta-del-diablo-960.mp4

# Imagen fija: el primer fotograma de la primera toma
ffmpeg -ss 9.68 -i original.mp4 -frames:v 1 -vf scale=1280:-2 -c:v libwebp -quality 66 public/videos/punta-del-diablo.webp
# Miniaturas, en segundos del original: rocas 1, atardecer 3.8, pueblo 6.3 y punta 10.8
ffmpeg -ss 1 -i original.mp4 -frames:v 1 -vf scale=480:-2 -c:v libwebp -quality 74 public/videos/toma-rocas.webp
```
