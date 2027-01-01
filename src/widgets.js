// The pieces the screens are drawn with.
import { favArtists, favs } from "./library.js";
import { MAX_ROWS } from "./music.js";

export const ART = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-bettixmusic/main/assets/";
export const FILL = { top: 0, left: 0, right: 0, bottom: 0 };
export const safeKey = (v) => String(v).replace(/[^A-Za-z0-9_-]/g, "_");
export const PAD = { compact: 16, expanded: 48 };
export const tw = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
export const label = (es, en) => tw(es, en, "labelText");
export const ev = (event, arg) => ({ event, ...(arg !== undefined ? { arg: String(arg) } : {}) });
export const text = (key, value, style, extra) => ({ type: "Text", key, style, maxLines: 1, text: value, ...extra });
export const col = (key, children, extra) => ({ type: "Column", key, crossAxisAlignment: "stretch", children, ...extra });
export const row = (key, children, extra) => ({ type: "Row", key, crossAxisAlignment: "center", children, ...extra });
export const rail = (key, children) => ({ type: "SingleChildScrollView", key, direction: "horizontal", gap: 12, children });
export const pic = (key, url, size, extra) => ({ type: "Image", key, ...(url ? { url } : {}), w: size, h: size, aspect: "1:1", fit: "cover", radius: "medium", alt: "", fallback: { type: "Icon", key: key + "f", name: "music", size: 32, color: "muted" }, ...extra });

export function section(key, es, en, children, more) {
  return col(key, [
    row(key + "H", [{ type: "Text", key: key + "T", style: "h4", bold: true, flex: 1, ...tw(es, en) }, ...(more ? [{ type: "TextButton", key: key + "M", ...label(more[0], more[1]), onPressed: more[2] }] : [])]),
    ...children], { gap: 8 });
}

// Las acciones llevan "lista|id": la lista dice qué suena después.
export function songRow(x, list, liked, rank) {
  const k = list + "-" + x.id, on = liked.has(x.id);
  return row(k, [
    ...(rank ? [text(k + "R", String(rank), "h5", { bold: true, w: 32, textAlign: "center", color: rank < 4 ? "primary" : "muted" })] : []),
    pic(k + "I", x.i, 48),
    col(k + "C", [text(k + "N", x.t, "p", { bold: true }), ...(x.a ? [text(k + "A", x.a, "caption", { color: "muted" })] : [])], { flex: 1, gap: 4 }),
    { type: "IconButton", key: k + "F", icon: "heart", color: on ? "primary" : "muted", ...(on ? label("Quitar de favoritas", "Remove from favorites") : label("Guardar en favoritas", "Add to favorites")), onPressed: ev("fav", list + "|" + x.id) },
  ], { gap: 12, padding: { x: 4, y: 8 }, radius: "medium", onTap: ev("play", list + "|" + x.id) });
}
export function songList(songs, list, ranked) {
  const liked = new Set(favs().map((x) => x.id));
  return { type: "GridView", key: "g-" + list, columns: { compact: 1, medium: 2, expanded: 2 }, gap: 4, children: songs.slice(0, MAX_ROWS).map((x, i) => songRow(x, list, liked, ranked ? i + 1 : 0)) };
}
export function card(prefix, x, onTap) {
  const k = safeKey(prefix + "-" + x.id);
  return col(k, [pic(k + "I", x.i, 120), text(k + "N", x.t, "p", { bold: true }), ...(x.a || x.d ? [text(k + "A", [x.a, x.d ? Math.floor(x.d / 60) + ":" + String(Math.floor(x.d % 60)).padStart(2, "0") : ""].filter(Boolean).join(" · "), "caption", { color: "muted" })] : [])], { w: 120, gap: 4, radius: "medium", onTap });
}
export const songCards = (songs, list) => rail("r-" + safeKey(list), songs.slice(0, 10).map((x) => card(list, x, ev("play", list + "|" + x.id))));
export const openArg = (type, x) => type + "|" + x.id + "|" + (x.q || x.t);

export function artistCards(artists, list, ranked) {
  const liked = new Set(favArtists().map((x) => x.id));
  return rail("r-" + list, artists.map((x, n) => {
    const k = list + "-" + n, on = !!x.id && liked.has(x.id);
    return { type: "Stack", key: k, w: 120, radius: "large", background: "surface", onTap: ev("go", openArg("artist", x)), children: [
      col(k + "C", [pic(k + "I", x.i, 80, { radius: "full" }), text(k + "N", x.t, "p", { bold: true, textAlign: "center" }), ...(x.a ? [text(k + "A", x.a, "caption", { color: "muted", textAlign: "center" })] : [])], { gap: 8, padding: { x: 8, top: 16, bottom: 12 }, crossAxisAlignment: "center", w: 120 }),
      ...(ranked ? [{ type: "Badge", key: k + "R", text: String(n + 1), positioned: { left: 8, top: 72 } }] : []),
      ...(x.id ? [{ type: "IconButton", key: k + "F", icon: "heart", color: on ? "primary" : "muted", ...(on ? label("Dejar de seguir", "Unfollow") : label("Seguir artista", "Follow artist")), onPressed: ev("favArtist", list + "|" + n), positioned: { right: 0, top: 0 } }] : [])] };
  }));
}

export function genreTile(g, n) {
  const k = "gen-" + n;
  return { type: "Stack", key: k, h: 80, radius: "medium", onTap: ev("go", openArg("genre", g)), children: [
    { type: "Image", key: k + "I", url: ART + "cat-" + (n % 8) + ".png", fit: "cover", h: 80, alt: "", positioned: FILL },
    text(k + "T", g.t, "h5", { bold: true, maxLines: 2, positioned: { left: 12, top: 12, right: 12 } })] };
}
export const genreGrid = (genres) => ({ type: "GridView", key: "genres", columns: { compact: 2, medium: 4, expanded: 6 }, gap: 12, children: genres.map(genreTile) });

export const playButtons = (k, list) => row(k, [
  { type: "ElevatedButton", key: k + "P", icon: "play", ...label("Escuchar", "Play"), onPressed: ev("playAll", list) },
  { type: "Button", variant: "secondary", key: k + "S", icon: "sync", ...label("Aleatorio", "Shuffle"), onPressed: ev("shuffle", list) }], { gap: 8 });

export function hero(home) {
  const h = home.hero, n = home.songs.length, m = home.artists.length;
  const count = (k, icon, es, en) => row(k, [{ type: "Icon", key: k + "I", name: icon, size: 16 }, { type: "Text", key: k + "T", style: "label", bold: true, ...tw(es, en) }], { gap: 4 });
  const info = col("heroIn", [
    ...(h.b && h.b.toLowerCase() !== h.t.toLowerCase() ? [text("heroB", h.b, "label", { bold: true })] : []),
    row("heroTop", [
      col("heroTx", [text("heroT", h.t, "h1", { bold: true }), ...(h.s ? [text("heroS", h.s, "caption", { maxLines: 3 })] : [])], { flex: 1, gap: 4 }),
      { type: "Stack", key: "heroArt", w: 160, h: 120, children: [
        { type: "Image", key: "heroD", url: ART + "disc.png", fit: "contain", alt: "", positioned: { right: 0, top: 8, width: 104, height: 104 } },
        pic("heroC", h.i, 120, { positioned: { left: 0, top: 0, width: 120, height: 120 } })] }], { gap: 12 }),
    row("heroN", [count("hs", "music", n + " canciones", n + " songs"), ...(m ? [count("ha", "person", m + " artistas", m + " artists")] : [])], { gap: 16 }),
    playButtons("heroP", "home"),
  ], { gap: 12, padding: { compact: 16, expanded: 24 } });
  return { type: "Stack", key: "hero", radius: "large", children: [{ type: "Image", key: "heroBg", url: ART + "hero.png", fit: "cover", alt: "", positioned: FILL }, info] };
}

// Destacadas del Top, que van pasando solas.
export const spotlight = (songs) => ({ type: "PageView", key: "spot", h: 80, autoPlayMs: 6000, viewportFraction: { compact: 1, expanded: 0.5 }, padEnds: false, children: songs.slice(0, 5).map((x, n) => row("sp" + n, [
  text("sp" + n + "R", "#" + (n + 1), "h4", { bold: true, color: "primary", w: 40, textAlign: "center" }), pic("sp" + n + "I", x.i, 48),
  col("sp" + n + "C", [text("sp" + n + "N", x.t, "p", { bold: true }), text("sp" + n + "A", x.a || " ", "caption", { color: "muted" })], { flex: 1, gap: 4 }),
  { type: "Icon", key: "sp" + n + "P", name: "play", size: 24, color: "primary" }], { gap: 12, padding: { x: 12, y: 8 }, radius: "large", background: "surface", onTap: ev("play", "home|" + x.id) })) });

export const failed = () => ({ type: "MaterialBanner", key: "fail", role: "error", ...tw("No se pudo cargar. Revisa tu conexión.", "Could not load. Check your connection."), action: { ...tw("Reintentar", "Retry", "label"), onTap: ev("retry") } });
export const empty = (key, icon, title, body) => ({ type: "emptyState", key, icon, ...tw(title[0], title[1], "title"), ...tw(body[0], body[1]) });
export const skeleton = () => [{ type: "Skeleton", key: "sk0", shape: "block", h: 240 }, ...[1, 2, 3, 4].map((i) => ({ type: "Skeleton", key: "sk" + i, shape: "block", h: 64 }))];

export function searchField(st) {
  return { type: "TextField", key: "q", kind: "search", ...label("Buscar canción, artista o álbum", "Find a song, artist or album"), maxLength: 80, value: st.q || "", onChanged: "typing", onSubmitted: "search", trailingIcon: "search", ...tw("Buscar", "Search", "trailingLabel"), onTrailingTap: "search" };
}
