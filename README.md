# BettixMusic

Plugin de [Kino](https://kinotvapp.github.io/kino-plugins/) para escuchar la música de Cinebetix: canciones del momento, géneros y búsqueda.

## Qué trae

- **Pantalla propia** con Inicio, Buscar y tu música, donde quedan las canciones que guardas como favoritas.
- **Letra** en el reproductor de música de Kino, cuando la canción la tiene.
- **Sigue sonando:** al terminar una canción pasa a la siguiente.
- Una fila de tendencias en el Inicio de Kino, y sus géneros en Categorías.

## Instalar

No aparece en la tienda de Kino. Para instalarlo: **Plugins ▸ Agregar plugins ▸ +** (en la TV, **Ajustes ▸ Plugins ▸ +**), y pega la dirección
de este repositorio.

Necesita Kino 0.9.96 o más nuevo. Al instalar, Kino muestra en rojo que puede abrir páginas web ocultas y reproducir desde cualquier servidor
que indique.

## La primera vez

El sitio pide comprobar que eres una persona. Toca **Verificar**: se abre una ventana del sitio, la pasas y listo. La verificación vence cada
cierto tiempo y, cuando hace falta, el plugin la vuelve a pedir.

## Desarrollo

`plugin.js` se edita directamente. Se revisa con `node sdk/validate.mjs .` y se prueba con `node --test`.

No es un plugin oficial ni aloja música. Licencia Apache-2.0 (ver `LICENSE` y `NOTICE`).
