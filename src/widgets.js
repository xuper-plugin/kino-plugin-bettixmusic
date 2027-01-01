// The pieces the screens are drawn with: the colours of the stations, the waves that come out of a cover, rows and cards.
import { MARKS } from "./art.js";
import { favs } from "./library.js";
import { MAX_ROWS, itemOf } from "./music.js";
import { ev, label, tw } from "./words.js";

export const INK = "#1A0D3F", DEEP = "#120829", SOFT = "#2C1B63", PAPER = "#F6F1FF", FAINT = "#BBAEE6", GOLD = "#FFC857";
// A station's colours: its ground, two waves over it and what is written on it.
export const LOOKS = {
  sun: ["#FF6B3D", "#FF8257", "#FF9B76", "#240A00"], rose: ["#B5179E", "#C232AC", "#CF52BB", "#FFF4FD"], sky: ["#3D2BFF", "#5444FF", "#6D5FFF", "#FFFFFF"],
  leaf: ["#12A884", "#2FB596", "#4FC3A8", "#00231B"], paper: ["#DCD2FF", "#CFC2FF", "#C0B0FF", "#1A0D3F"], gold: ["#FFC857", "#FFD27A", "#FFE0A3", "#2A1A00"],
};
export const FILL = { top: 0, left: 0, right: 0, bottom: 0 };
export const safeKey = (v) => String(v).replace(/[^A-Za-z0-9_-]/g, "_");
export const openArg = (type, x) => type + "|" + x.id + "|" + x.t;

// Kino's player takes the cover and the artist of a song from a title card of the screen that plays it, and these rows are drawn by hand: every
// song that a press here may start goes in one hidden row of cards too.
let playable = [];
export const mayPlay = (songs) => { playable.push(...songs); return songs; };
export function playableCards() {
  const items = [...new Map(playable.map((x) => [x.id, itemOf(x)])).values()].slice(0, 60);
  playable = [];
  return items.length ? [{ type: "titleGrid", key: "playable", hidden: true, items }] : [];
}

export const text = (key, value, style, extra) => ({ type: "Text", key, style, maxLines: 1, text: value, ...extra });
export const col = (key, children, extra) => ({ type: "Column", key, crossAxisAlignment: "stretch", children, ...extra });
export const row = (key, children, extra) => ({ type: "Row", key, crossAxisAlignment: "center", children, ...extra });
export const rail = (key, children, gap = 12) => ({ type: "SingleChildScrollView", key, direction: "horizontal", gap, children });
export const pic = (key, url, size, extra) => ({ type: "Image", key, ...(url ? { url } : {}), w: size, h: size, aspect: "1:1", fit: "cover", radius: "medium", alt: "", fallback: { type: "Icon", key: key + "f", name: "music", size: 32, color: "muted" }, ...extra });
/** The display letter. [thin]: the other one, for the quiet moods. */
export const big = (key, words, size, color, extra) => ({ type: "Text", key, style: size > 30 ? "h1" : "h3", font: "fuerte", size, color, ...words, ...extra });

// The waves out of a cover whose centre is at [cx, cy] of a [w] x [h] box: two radial fills with hard edges, one over the other (a fill takes
// eight colours). [r]: the cover's radius with its rim; [k]: how wide the waves are.
export function waves(key, [a, b, c], w, h, cx, cy, r, k = 1) {
  const side = Math.max(w, h), at = (px) => Math.min(1, Math.round((r + px * k) / side * 1000) / 1000), none = a + "00";
  const fill = (n, colors, edges) => ({ type: "Column", key: key + n, positioned: FILL, children: [{ type: "Spacer", key: key + n + "s" }], background: { type: "gradient", colors, stops: edges.flatMap((e) => [at(e), at(e)]).slice(0, colors.length), center: [cx / w, cy / h], radius: 1 } });
  return [fill("1", [c, a, a, b, b, a, a, b], [0, 18, 56, 86]), fill("2", [none, a, a, b, b, a], [126, 162, 210])];
}
const disc = (key, url, cx, cy, size) => pic(key, url, 160, { w: undefined, h: undefined, radius: "full", positioned: { left: Math.round(cx - size / 2), top: Math.round(cy - size / 2), width: size, height: size } });
const round = (key, size, background, icon, color, action, words, pos) => ({ type: "Stack", key, radius: "full", background, onTap: action, ...(pos ? { positioned: { ...pos, width: size, height: size } } : { w: size, h: size }), ...words, children: [
  row(key + "r", [{ type: "Icon", key: key + "i", name: icon, size: size > 60 ? 32 : 24, color }], { positioned: FILL, mainAxisAlignment: "center" })] });
export const iconRound = round;

export const TABS = [["home", "home", "Emisoras", "Stations"], ["search", "search", "Buscar", "Search"], ["mine", "heart", "Mi música", "My music"]];
/** A TV's sections, at the top of each page and gone with it on the way down: a bar always there would take a seventh of the screen. */
export const tvTop = (tab, ink, paper, on = ink) => row("tvT", [big("brand", { text: "Music" }, 19, ink, { maxLines: 1 }), { type: "Spacer", key: "tvG", w: 16 },
  ...TABS.map(([id, icon, es, en]) => row("tab-" + id, [{ type: "Icon", key: "ti-" + id, name: icon, size: 24, color: id === tab ? paper : ink }, { type: "Text", key: "tt-" + id, style: "p", bold: true, maxLines: 1, color: id === tab ? paper : ink, ...tw(es, en) }], { gap: 8, padding: { x: 16 }, h: 40, radius: "full", ...(id === tab ? { background: on } : {}), ...(id === tab && id !== "home" ? { autofocus: true } : {}), onTap: ev("tab", id) })),
  { type: "Spacer", key: "tvF", flex: 1 }, round("toMemory", 40, paper + "00", "settings", ink, ev("page", "memory"), label("Ajustes", "Settings"))], { gap: 8 });

/** A station, as wide as the screen. */
export function stationHero(s, { w, tv, top, more }) {
  const look = LOOKS[s.look] || LOOKS.sun, h = tv ? 320 : 480, cx = tv ? w * 0.78 : w - 145, cy = tv ? 182 : 196 + top / 2, size = 180;
  return { type: "Stack", key: "hero", h, background: look[0], onSwipeLeft: ev("turn", "1"), onSwipeRight: ev("turn", "-1"), children: [
    ...waves("hw", look, w, h, cx, cy, size / 2 + 20, tv ? 1.3 : 1), disc("hc", s.cover, cx, cy, size),
    ...(tv ? [col("tvC", [tvTop("home", look[3], look[0])], { positioned: { left: 48, right: 48, top: 20 } })]
      : [big("brand", { text: "Music" }, 19, look[3], { positioned: { left: 22, top: top + 20 } }), round("toMemory", 48, look[0] + "00", "settings", look[3], ev("page", "memory"), label("Ajustes", "Settings"), { right: 64, top: top + 6 })]),
    col("ht", [big("hn", tw(s.name[0], s.name[1]), tv ? 36 : 38, look[3], { maxLines: tv ? 2 : 3 }), { type: "Text", key: "hy", style: "p", maxLines: tv ? 1 : 3, color: look[3], ...tw(s.why[0], s.why[1]) },
      ...(tv ? [row("hb", [{ type: "ElevatedButton", key: "hplay", icon: "play", autofocus: true, ...label("Escuchar", "Play"), onPressed: ev("station", s.id) }, ...more], { gap: 12, padding: { top: 4 } })] : [])],
      { gap: 8, positioned: { left: tv ? 48 : 22, ...(tv ? { width: Math.round(w * 0.52) } : { right: 112 }), bottom: tv ? 16 : 24 } }),
    ...(tv ? [] : [round("hplay", 72, look[3], "play", look[0], ev("station", s.id), label("Escuchar esta emisora", "Play this station"), { right: 22, bottom: 24 })]),
  ] };
}
/** The dial under it: the station tuned in the middle, the ones beside it a tap away. */
export function dial(all, at, { w, tv }) {
  const name = (s, n, on) => s ? { type: "Stack", key: "dl" + n, flex: 1, h: 64, ...(on ? {} : { onTap: ev("tune", s.id) }), children: [{ type: "Text", key: "dt" + n, style: "p", maxLines: 2, textAlign: "center", bold: on, color: on ? "#FFFFFF" : FAINT, ...tw(s.name[0], s.name[1]), positioned: { left: 4, right: 4, top: 14 } }] } : { type: "Spacer", key: "dl" + n, flex: 1 };
  return { type: "Stack", key: "dial", h: tv ? 80 : 96, background: DEEP, onSwipeLeft: ev("turn", "1"), onSwipeRight: ev("turn", "-1"), children: [
    { type: "Image", key: "marks", url: MARKS, fit: "width", aspect: "5:1", alt: "", positioned: { left: 0, right: 0, bottom: 0 } },
    row("dn", [name(all[at - 1], 0), name(all[at], 1, true), name(all[at + 1], 2)], { positioned: { left: 0, right: 0, top: 0, height: 64 } }),
    { type: "Column", key: "needle", background: GOLD, radius: "small", children: [{ type: "Spacer", key: "needleS" }], positioned: { left: Math.round(w / 2) - 2, bottom: 0, width: 4, height: 34 } }] };
}

/** A card with its own colours, a cover with waves and what it is. */
export function mixCard(x, prefix, action) {
  const k = prefix + "-" + safeKey(x.id), look = LOOKS[x.look] || LOOKS.leaf;
  mayPlay(x.songs.slice(0, 1));
  return { type: "Stack", key: k, w: 240, h: 320, radius: "large", background: look[0], onTap: action, children: [...waves(k + "w", look, 240, 320, 170, 70, 76, 0.6), disc(k + "c", x.cover, 170, 70, 124),
    col(k + "t", [big(k + "n", tw(x.name[0], x.name[1]), 24, look[3], { maxLines: 3 }), { type: "Text", key: k + "y", style: "caption", maxLines: 2, color: look[3], ...tw(x.why[0], x.why[1]) }], { gap: 8, positioned: { left: 16, right: 16, bottom: 16 } })] };
}
export function genreTile(g, n) {
  const k = "gen-" + n, look = LOOKS[["sun", "sky", "leaf", "rose", "paper", "gold"][n % 6]];
  return { type: "Stack", key: k, h: 96, radius: "large", background: look[0], onTap: ev("go", openArg("genre", g)), children: [waves(k + "w", look, 166, 96, 150, 96, 18, 0.5)[0], big(k + "t", { text: g.t }, 17, look[3], { maxLines: 2, positioned: { left: 14, top: 12, right: 12 } })] };
}
export const genreGrid = (genres) => ({ type: "GridView", key: "genres", columns: { compact: 2, medium: 4, expanded: 4 }, gap: 12, children: genres.map(genreTile) });

export function section(key, es, en, children, more) {
  return col(key, [
    row(key + "H", [{ type: "Text", key: key + "T", style: "h4", bold: true, flex: 1, maxLines: 2, ...tw(es, en) }, ...(more ? [{ type: "TextButton", key: key + "M", ...label(more[0], more[1]), onPressed: more[2] }] : [])]),
    ...children], { gap: 12 });
}

// A row's action carries "list|id": the list says what plays next. [x.w]: why it is there.
export function songRow(x, list, liked, rank) {
  const k = safeKey(list) + "-" + x.id, on = liked.has(x.id);
  return row(k, [
    ...(rank ? [big(k + "R", { text: String(rank) }, 28, GOLD, { w: 40, maxLines: 1 })] : []),
    pic(k + "I", x.i, 48),
    col(k + "C", [text(k + "N", x.t, "p", { bold: true }), ...(x.w || x.a ? [text(k + "A", x.w || x.a, "caption", { color: FAINT })] : [])], { flex: 1, gap: 4 }),
    { type: "IconButton", key: k + "F", icon: "heart", color: on ? "primary" : "muted", ...(on ? label("Quitar de favoritas", "Remove from favorites") : label("Guardar en favoritas", "Add to favorites")), onPressed: ev("fav", list + "|" + x.id) },
    { type: "IconButton", key: k + "M", icon: "more_vert", color: "muted", ...label("Opciones de " + x.t, "Options of " + x.t), onPressed: ev("song", list + "|" + x.id) },
  ], { gap: 8, padding: { x: 4, y: 8 }, radius: "medium", onTap: ev("play", list + "|" + x.id), onLongPress: ev("song", list + "|" + x.id) });
}
export function songList(songs, list, ranked) {
  const liked = new Set(favs().map((x) => x.id));
  return { type: "GridView", key: "g-" + safeKey(list), columns: { compact: 1, medium: 2, expanded: 2 }, gap: 4, children: mayPlay(songs.slice(0, MAX_ROWS)).map((x, i) => songRow(x, list, liked, ranked ? i + 1 : 0)) };
}
export function card(prefix, x, onTap, onLongPress) {
  const k = safeKey(prefix + "-" + x.id);
  return col(k, [pic(k + "I", x.i, 120), text(k + "N", x.t, "p", { bold: true }), ...(x.a ? [text(k + "A", x.a, "caption", { color: FAINT })] : [])], { w: 120, gap: 4, radius: "medium", onTap, ...(onLongPress ? { onLongPress } : {}) });
}
export const songCards = (songs, list) => rail("r-" + safeKey(list), mayPlay(songs.slice(0, 10)).map((x) => card(list, x, ev("play", list + "|" + x.id), ev("song", list + "|" + x.id))));
export const openCards = (key, type, list) => rail("r-" + key, list.map((x) => card(key, x, ev("go", openArg(type, x)))));
export const people = (key, list) => rail("r-" + key, list.map((x, n) => { const k = key + n; return col(k, [pic(k + "I", x.i, 96, { radius: "full" }), text(k + "N", x.t, "caption", { bold: true, textAlign: "center", maxLines: 2 })], { w: 96, gap: 8, crossAxisAlignment: "center", onTap: ev("go", openArg("artist", x)) }); }));
/** Words that flow in lines of a page [w] wide, as their letters let them: the moods. */
export function flow(key, words, w, size, draw) {
  const lines = [[]];
  let left = w;
  for (const x of words) { const need = x.t.length * size * 0.72 + 20; if (need > left && lines[lines.length - 1].length) { lines.push([]); left = w; } lines[lines.length - 1].push(x); left -= need; }
  return col(key, lines.map((line, n) => row(key + n, line.map(draw), { gap: 16 })), { gap: 8 });
}
/** A small way back in: its picture, its name and what it is. */
const KIND = { artist: ["Artista", "Artist"], album: ["Álbum", "Album"], playlist: ["Lista", "Playlist"] };
export const quick = (x, n) => (x.type || mayPlay([x])) && row("qk" + n, [pic("qk" + n + "I", x.i, 48, { radius: "none" }), col("qk" + n + "C", [text("qk" + n + "T", x.t, "caption", { bold: true }), { type: "Text", key: "qk" + n + "K", style: "caption", maxLines: 1, color: FAINT, ...(x.type ? tw(...KIND[x.type]) : { text: x.a || " " }) }], { flex: 1, gap: 0 })],
  { gap: 8, h: 48, radius: "medium", background: SOFT, onTap: x.type ? ev("go", openArg(x.type, x)) : ev("play", "recents|" + x.id) });

export const failed = () => ({ type: "MaterialBanner", key: "fail", role: "error", ...tw("No se pudo cargar. Revisa tu conexión.", "Could not load. Check your connection."), action: { ...tw("Reintentar", "Retry", "label"), onTap: ev("retry") } });
export const empty = (key, icon, title, body) => ({ type: "emptyState", key, icon, ...tw(title[0], title[1], "title"), ...tw(body[0], body[1]) });
export const skeleton = () => [{ type: "Skeleton", key: "sk0", shape: "block", h: 240 }, ...[1, 2, 3, 4].map((i) => ({ type: "Skeleton", key: "sk" + i, shape: "block", h: 64 }))];
/** The head of a page that is not the Home: a way back and its name. */
export const pageHead = (es, en, size = 32) => col("ph", [{ type: "Row", key: "phr", children: [{ type: "IconButton", key: "back", icon: "arrow_back", ...label("Volver", "Back"), onPressed: ev("back") }] }, ...(es ? [big("pht", tw(es, en), size, PAPER, { maxLines: 2 })] : [])], { gap: 4 });
