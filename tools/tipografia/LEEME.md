# Tipografía del sitio

Una sola familia: **Saira**, de Omnibus-Type, con licencia [SIL Open Font License 1.1](https://openfontlicense.org). Es variable en peso
(100 a 900) y en ancho (50 % a 125 %). El ancho es lo que permite que todos los renglones de un titular midan lo mismo, como tablas
cortadas a medida.

`saira.py` recorta la fuente original a las letras que usa la web (`public/saira-latin.woff2`) y mide cada mayúscula en cada ancho
(`src/config/sairaAnchos.json`). Con esa tabla, `src/lib/titular.ts` calcula los renglones al armar la página, sin medir en el navegador:
por eso el texto no salta al cargar. Si se cambia la fuente hay que rehacer los dos archivos juntos.

```sh
pip install fonttools brotli uharfbuzz
python3 -I tools/tipografia/saira.py "Saira[wdth,wght].ttf"   # de https://github.com/google/fonts/tree/main/ofl/saira
```

El texto completo de la licencia se publica en `public/fuentes-licencia.txt`.
