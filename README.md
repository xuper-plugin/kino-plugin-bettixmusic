# BettixMusic

Plugin de [Kino](https://kinotvapp.github.io/kino-plugins/) para escuchar música de YouTube Music, sin cuenta y sin verificación.

## Qué trae

- **Pantalla propia** con Inicio (lo más escuchado en tu país, artistas y géneros), Buscar y Mi música, con tus favoritas.
- **Sigue sonando:** al terminar la lista que abriste, pone canciones parecidas.
- **Letra** en el reproductor de música de Kino, cuando la canción la tiene.
- **Sin conexión:** mientras escuchas, guarda las siguientes canciones (unas siete, en un sonido más liviano). Si te quedas sin internet, la
  música sigue con ellas; están en Mi música. Necesita Kino 1.2.0 o más nuevo.
- Una fila de tendencias en el Inicio de Kino, y sus géneros en Categorías.

## Instalar

No aparece en la tienda de Kino. Para instalarlo: **Plugins ▸ Agregar plugins ▸ +** (en la TV, **Ajustes ▸ Plugins ▸ +**), y pega la dirección
de este repositorio. Necesita Kino 0.9.96 o más nuevo.

Al instalar, Kino muestra en rojo que puede abrir páginas web ocultas: solo lo hace cuando YouTube no entrega una canción por el camino normal.

## Si una canción no suena

YouTube a veces deja de entregar audio a una conexión por un rato. El plugin lo nota, espera 10 minutos antes de volver a insistir y, mientras
tanto, prueba con una página oculta.

## Desarrollo

El código está en `src/` y de ahí se genera `plugin.js`, el único archivo que lee Kino (no se edita a mano):

| Archivo | Qué hace |
|---|---|
| `src/index.js` | Lo que llama Kino |
| `src/youtube.js` | Pregunta a YouTube Music y lee sus respuestas |
| `src/music.js` | La música en la forma que dibujan las pantallas |
| `src/audio.js` | El audio de una canción |
| `src/offline.js` | Las canciones guardadas para escuchar sin conexión |
| `src/library.js` | Favoritas, historial y la lista que suena |
| `src/screen.js`, `src/widgets.js`, `src/events.js` | Las pantallas y lo que hace cada toque |

`npm install`, `npm run build`, `npm test` y `npm run validate`. Las pruebas usan respuestas reales grabadas (`test/fixtures`): no tocan internet.

No es un plugin oficial ni aloja música. Basado en parte en
[kino-plugin-ytmusic](https://github.com/JuandreXter/kino-plugin-ytmusic), de JuandreXter. Licencia Apache-2.0 (ver `LICENSE` y `NOTICE`).
