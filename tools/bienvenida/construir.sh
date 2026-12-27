#!/usr/bin/env bash
# Arma el video de la bienvenida: cuatro tomas en un solo video que vuelve a empezar sin corte. Hace falta ffmpeg.
# Uso: tools/bienvenida/construir.sh original.mp4
set -euo pipefail
original=$1
salida="$(dirname "$0")/../../public/videos"
mkdir -p "$salida"

# Fotogramas del original que usa cada toma. Del 225 al 289 está el palmar, que no va.
# La última es el principio de la punta otra vez: el video termina fundiéndose en su propio comienzo.
# Todos los fotogramas son los filmados: pasar de 29,97 a 23,976 por segundo lo hace un 25 % más lento sin inventar ninguno.
cps=24000/1001
seg() { awk "BEGIN { printf \"%.6f\", $1 * 1001 / 24000 }"; }
fundido=$(seg 12)

# arma <nombre> <medida> <calidad> <recorte de punta, atardecer, rocas y pueblo sobre el original en 4K>
arma() {
  local cola="scale=$2:flags=lanczos,setpts=N/($cps)/TB,fps=$cps,settb=1001/24000,format=yuv420p"
  ffmpeg -v error -y -i "$original" -i "$original" -i "$original" -i "$original" -i "$original" -filter_complex "
    [0:v:0]trim=start_frame=290:end_frame=367,crop=$4,$cola[punta];
    [1:v:0]trim=start_frame=79:end_frame=157,crop=$5,$cola[atardecer];
    [2:v:0]trim=start_frame=0:end_frame=79,crop=$6,$cola[rocas];
    [3:v:0]trim=start_frame=157:end_frame=225,crop=$7,$cola[pueblo];
    [4:v:0]trim=start_frame=290:end_frame=303,crop=$4,$cola[vuelta];
    [punta][atardecer]xfade=duration=$fundido:offset=$(seg 65)[a];
    [a][rocas]xfade=duration=$fundido:offset=$(seg 131)[b];
    [b][pueblo]xfade=duration=$fundido:offset=$(seg 198)[c];
    [c][vuelta]xfade=duration=$fundido:offset=$(seg 254)[d];
    [d]trim=start_frame=13,setpts=PTS-STARTPTS[v]" \
    -map "[v]" -an -sn -dn -map_metadata -1 -c:v libx264 -preset slow -crf "$3" -refs 4 -level 4.1 \
    -movflags +faststart "$salida/$1.mp4"
  # La imagen fija es el primer fotograma: al arrancar el video no se nota el cambio.
  ffmpeg -v error -y -i "$salida/$1.mp4" -frames:v 1 -c:v libwebp -quality 64 "$salida/$1.webp"
}

arma bienvenida-ancho 1920:824 30 3840:1648:0:100 3840:1648:0:40 3840:1648:0:256 3840:1648:0:150 &
arma bienvenida-alto 800:1000 30 1728:2160:1420:0 1728:2160:760:0 1728:2160:700:0 1728:2160:1100:0 &
wait
