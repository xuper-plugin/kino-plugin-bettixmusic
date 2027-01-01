# Music

Plugin de [Kino](https://kinotvapp.github.io/kino-plugins/) con emisoras a tu gusto, sin cuenta: aprende de lo que oyes y arma tu música.

## Qué trae

- **Emisoras** que se sintonizan con un dial: la de esta hora del día, la del artista al que más vuelves, lo que casi seguro te gusta, lo que dejaste
  de poner. Cada una dice por qué está ahí.
- **Aprende mientras escuchas:** cuando oyes una canción completa, busca otras parecidas por detrás, y el Inicio te dice «Porque oíste a…».
- **Pide con tus palabras:** «algo para manejar de noche». Contesta la IA que tengas en Kino (ClaudIA, si la instalaste). También encuentra una canción
  por un pedazo de la letra.
- **Letra palabra por palabra** (lrc.red), o línea por línea (LRCLIB), o la de YouTube Music como texto: la mejor que haya.
- **Sin conexión:** guarda las siguientes canciones (unas siete, en un sonido más liviano) con su letra.
- **Lo que sé de ti:** una página para ver lo que aprendió, corregirlo o borrarlo.

Lo que aprende se queda en el aparato. La IA solo recibe los artistas que más oyes y lo que no quieres, y solo cuando le pides algo.

## Instalar

No aparece en la tienda de Kino. Para instalarlo: **Plugins ▸ Agregar plugins ▸ +** (en la TV, **Ajustes ▸ Plugins ▸ +**), y pega la dirección
de este repositorio. Necesita Kino 1.2.0 o más nuevo.

Al instalar, Kino muestra en rojo dos permisos: enviar texto a la IA, y abrir páginas web ocultas (solo cuando YouTube no entrega una canción por el
camino normal).

## Si una canción no suena

YouTube a veces deja de entregar audio a una conexión por un rato. El plugin lo nota, espera 10 minutos antes de volver a insistir y, mientras
tanto, prueba con una página oculta.

## Desarrollo

El código está en `src/` y de ahí se genera `plugin.js`, el único archivo que lee Kino (no se edita a mano):

| Archivo | Qué hace |
|---|---|
| `src/index.js` | Lo que llama Kino |
| `src/youtube.js`, `src/music.js` | Pregunta a YouTube Music y deja la música en la forma que usan las pantallas |
| `src/audio.js`, `src/offline.js` | El audio de una canción y las que se guardan |
| `src/lyrics.js` | La letra |
| `src/memory.js`, `src/discover.js`, `src/stations.js` | Lo que aprende, los parecidos y las emisoras |
| `src/ai.js` | Lo que se le pide a la IA |
| `src/screen.js`, `src/widgets.js`, `src/events.js` | Las pantallas y lo que hace cada toque |
| `src/library.js` | Favoritas, historial y la lista que suena |

`npm install`, `npm run build`, `npm test` y `npm run validate`. Las pruebas usan respuestas reales grabadas (`test/fixtures`): no tocan internet.

No es un plugin oficial ni aloja música. Basado en parte en
[kino-plugin-ytmusic](https://github.com/JuandreXter/kino-plugin-ytmusic), de JuandreXter. Licencia Apache-2.0 (ver `LICENSE` y `NOTICE`).
