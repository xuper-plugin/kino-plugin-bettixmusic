// @ts-check
/// <reference path="./kino.d.ts" />
// BettixMusic — plugin de Kino. Música de cinebetix.com.
// Auth igual a MovieBox: cookie bx_web vía visualBrowser (Cloudflare Turnstile).
// API: cinebetix.com/api/music/*. Stream: /api/music/stream/{id} → { streamUrl: "/api/music/cached/{id}?v=2" }.

// ==================== AUTH (igual que MovieBox) ====================
const WEB_BASE = "https://cinebetix.com";
const API_BASE = WEB_BASE;
const BROWSER_UA = "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

// Selectores a ocultar en la ventana de verificación (solo muestra el reto Turnstile).
const VERIFY_HIDE = ["body > *:not(.contenido)", ".fondo", ".marca", ".eyebrow", ".copia h1", ".copia > p", ".pie"];

// La cookie renovada en oculto (kino.storage) gana sobre la del ajuste (visualBrowser / pegada a mano).
function cookieHeader() {
  const base = (kino.config.get("cookieHeader") || "").trim();
  let renewed = "";
  try { renewed = ((kino.storage && kino.storage.get("bxWeb")) || "").trim(); } catch (e) { /* sin storage */ }
  if (!renewed) return base;
  const rest = base.split(/;\s*/).filter((c) => c && !/^bx_web=/.test(c));
  return [renewed, ...rest].join("; ");
}

// Renovación silenciosa de bx_web en una WebView oculta (solo desde resolve, iniciado por el usuario).
async function renewHidden(why) {
  const b = kino.browser;
  if (!b || typeof b.capture !== "function" || b.captureAll !== true) { kino.log("oculto: sin kino.browser.captureAll"); return false; }
  const t0 = Date.now();
  try {
    const p = await b.capture(WEB_BASE + "/", { waitForCookie: "bx_web", returnCookiesOnTimeout: true, timeoutMs: 20000 });
    const c = (p && p.cookies) || {};
    const v = c.bx_web;
    kino.log("oculto:", why, v ? "OK bx_web" : "SIN bx_web", (Date.now() - t0) + "ms");
    if (!v) return false;
    kino.storage.set("bxWeb", "bx_web=" + v);
    return true;
  } catch (e) {
    kino.log("oculto: falló", why, (e && (e.code || e.kinoCode)) || "", (e && e.message) || "");
    return false;
  }
}

function isAuthError(e) { return e && (e.code === "auth_required" || e.kinoCode === "auth_required"); }

// Solo para resolve (Kino no permite la ventana oculta en otro lado): si lanza auth_required intenta renovar en oculto y reintenta una vez.
async function withRenew(fn) {
  try { return await fn(); } catch (e) {
    if (!isAuthError(e) || !(await renewHidden("401"))) throw e;
    return fn();
  }
}

// Sin sesión, el Inicio y la búsqueda global quedan vacíos: un error saldría como «El Inicio no cargó» antes de poder verificar.
async function quietWithoutSession(fn) {
  if (!cookieHeader()) return [];
  try { return await fn(); } catch (e) { if (isAuthError(e)) return []; throw e; }
}

function appHeaders(extra) {
  const h = { Accept: "application/json", "User-Agent": BROWSER_UA, Referer: WEB_BASE + "/", Origin: WEB_BASE, ...(extra || {}) };
  const ck = cookieHeader();
  if (ck) h.Cookie = ck;
  return h;
}

// Headers para el stream de audio (nginx da 403 sin UA de navegador).
function streamHeaders() {
  const h = { "User-Agent": BROWSER_UA, Referer: WEB_BASE + "/" };
  const ck = cookieHeader();
  if (ck) h.Cookie = ck;
  return h;
}

function absUrl(u) { return !u ? u : (/^https?:/.test(u) ? u : WEB_BASE + (String(u).startsWith("/") ? u : "/" + u)); }

function withQuery(url, params) {
  if (!params) return url;
  const q = [];
  for (const k in params) {
    const v = params[k];
    if (v === undefined || v === null) continue;
    q.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
  }
  return q.length ? url + (url.includes("?") ? "&" : "?") + q.join("&") : url;
}

async function readOk(res, url) {
  if (res.status === 401 || res.status === 403) {
    throw kino.error("auth_required", `HTTP ${res.status}: ${url}`, {
      userMessage: "BettixMusic necesita verificación. Abre los ajustes del plugin y toca «Verificar».",
    });
  }
  if (res.status < 200 || res.status >= 300) throw kino.error(res.status === 404 ? "not_found" : "unavailable", `HTTP ${res.status}: ${url}`);
  return res.json();
}

async function apiGet(path, params) {
  const url = withQuery(API_BASE + "/" + String(path).replace(/^\//, ""), params);
  return readOk(await kino.fetch(url, { headers: appHeaders() }), url);
}

// ==================== DATOS ====================
// Canción: { id, title, artist, duration, thumbnail }; id = id de YouTube (11 caracteres).
// Tendencias y categoría responden en data; búsqueda, sugerencias y relacionadas, en results.
const API = "api/music/";
const enc = encodeURIComponent;
const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
const str = (v) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const link = (v) => (/^https?:\/\//.test(str(v)) ? str(v) : "");
const thumb = (u, size) => link(u).replace(/=w\d+-h\d+/, "=w" + size + "-h" + size);
const VALID_ID = /^[A-Za-z0-9._~-]{1,120}$/;

function songOf(x) {
  if (!x || !VALID_ID.test(str(x.id))) return null;
  return { id: str(x.id), t: str(x.title).slice(0, 200) || str(x.id), a: str(x.artist).slice(0, 200), i: thumb(x.thumbnail || x.i, 300), ...(Number(x.duration) > 0 ? { d: Number(x.duration) } : {}) };
}
const songsOf = (v) => [...new Map(listOf(v).map(songOf).filter(Boolean).map((x) => [x.id, x])).values()];
const artistOf = (x) => ({ id: str(x.id), t: str(x.name || x.title), i: thumb(x.avatar || x.thumbnail, 300), ...(str(x.genre) ? { a: str(x.genre) } : {}), ...(str(x.query) ? { q: str(x.query) } : {}) });
const albumOf = (x) => ({ id: str(x.id), t: str(x.title || x.name), a: [str(x.artist), str(x.year)].filter(Boolean).join(" · "), i: thumb(x.thumbnail, 300) });
const playlistOf = (x) => ({ id: str(x.id), t: str(x.name || x.title), a: str(x.author), i: thumb(x.thumbnail, 300) });
const mapped = (v, fn) => listOf(v).map(fn).filter((x) => x.t);

function itemOf(x) {
  return { id: x.id, ref: "song:" + x.id, title: x.t, kind: "music", ids: { youtube: x.id }, ...(x.a ? { artist: x.a } : {}), ...(x.i ? { poster: x.i } : {}), ...(x.d ? { runtimeMinutes: Math.max(1, Math.round(x.d / 60)) } : {}) };
}
const trackOf = (x) => ({ ref: "song:" + x.id, title: x.t, artist: x.a, ids: { youtube: x.id }, ...(x.i ? { still: x.i } : {}), ...(x.d ? { runtimeMinutes: Math.max(1, Math.round(x.d / 60)) } : {}) });

async function trending() {
  const d = (await apiGet(API + "trending")).data || {};
  const songs = songsOf(d.songs), h = d.hero || {};
  // El servidor titula "Top 50" aunque a veces junta menos canciones.
  const top = (v) => str(v).replace(/(top\s*)(\d+)/i, (m, p, n) => (songs.length && songs.length < Number(n) ? p + songs.length : m));
  return { songs, artists: mapped(d.artists, artistOf).slice(0, 10),
    genres: listOf(d.genres).filter((g) => str(g.id) && str(g.id) !== "all").map((g) => ({ id: str(g.id), t: str(g.label).replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, "") || str(g.id) })),
    hero: { t: top(h.title) || "Top", s: str(h.subtitle), b: top(h.badge), i: thumb(h.cover, 600) || (songs[0] ? songs[0].i : "") } };
}
const category = async (id) => songsOf(((await apiGet(API + "category/" + enc(id))).data || {}).songs);
const searchIn = async (kind, q) => (await apiGet(API + "search" + (kind === "songs" ? "" : "/" + kind), { q })).results;

// ==================== BIBLIOTECA (kino.storage) ====================
const read = (key) => { try { return JSON.parse(kino.storage.get(key) || "[]"); } catch (e) { return []; } };
const write = (key, v) => { try { kino.storage.set(key, JSON.stringify(v)); } catch (e) { kino.log("no se guardó", key, (e && e.message) || ""); } };
const favs = () => listOf(read("favs")), favArtists = () => listOf(read("favArtists")), recents = () => listOf(read("recents")), recentCats = () => listOf(read("cats"));
const putFirst = (key, x, max) => write(key, [x, ...listOf(read(key)).filter((y) => y.id !== x.id)].slice(0, max));
function toggle(key, x, max) {
  const list = listOf(read(key)), had = list.some((y) => y.id === x.id);
  write(key, had ? list.filter((y) => y.id !== x.id) : [x, ...list].slice(0, max));
  return !had;
}

// La sesión de escucha: la lista desde la que se tocó play. upNext entrega lo que sigue.
const session = () => { const s = read("session"); return { songs: listOf(s.songs), sent: s.sent === true }; };
function startPlay(songs) {
  const first = songs[0];
  if (!first) return { toast: tw("No hay canciones para escuchar.", "No songs to play.") };
  write("session", { songs: songs.slice(0, 100), sent: false });
  putFirst("recents", first, 40);
  return { go: { play: { ref: "song:" + first.id, kind: "music", id: first.id, title: first.t } } };
}
const known = (id) => [...session().songs, ...recents(), ...favs()].find((x) => x.id === id);
function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ==================== PANTALLA ====================
const ART = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-bettixmusic/main/assets/";
const FILL = { top: 0, left: 0, right: 0, bottom: 0 };
const safeKey = (v) => String(v).replace(/[^A-Za-z0-9_-]/g, "_");
const PAD = { compact: 16, expanded: 48 };
const RAILS = 4; // filas de categoría en el Inicio, con 8 canciones cada una
const MAX_ROWS = 50; // Kino admite 600 nodos por pantalla y cada fila usa 9
const tw = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
const label = (es, en) => tw(es, en, "labelText");
const ev = (event, arg) => ({ event, ...(arg !== undefined ? { arg: String(arg) } : {}) });
const text = (key, value, style, extra) => ({ type: "Text", key, style, maxLines: 1, text: value, ...extra });
const col = (key, children, extra) => ({ type: "Column", key, crossAxisAlignment: "stretch", children, ...extra });
const row = (key, children, extra) => ({ type: "Row", key, crossAxisAlignment: "center", children, ...extra });
const rail = (key, children) => ({ type: "SingleChildScrollView", key, direction: "horizontal", gap: 12, children });
const pic = (key, url, size, extra) => ({ type: "Image", key, ...(url ? { url } : {}), w: size, h: size, aspect: "1:1", fit: "cover", radius: "medium", alt: "", fallback: { type: "Icon", key: key + "f", name: "music", size: 32, color: "muted" }, ...extra });

function section(key, es, en, children, more) {
  return col(key, [
    row(key + "H", [{ type: "Text", key: key + "T", style: "h4", bold: true, flex: 1, ...tw(es, en) }, ...(more ? [{ type: "TextButton", key: key + "M", ...label(more[0], more[1]), onPressed: more[2] }] : [])]),
    ...children], { gap: 8 });
}

// Las acciones llevan "lista|id": la lista dice qué suena después.
function songRow(x, list, liked, rank) {
  const k = list + "-" + x.id, on = liked.has(x.id);
  return row(k, [
    ...(rank ? [text(k + "R", String(rank), "h5", { bold: true, w: 32, textAlign: "center", color: rank < 4 ? "primary" : "muted" })] : []),
    pic(k + "I", x.i, 48),
    col(k + "C", [text(k + "N", x.t, "p", { bold: true }), ...(x.a ? [text(k + "A", x.a, "caption", { color: "muted" })] : [])], { flex: 1, gap: 4 }),
    { type: "IconButton", key: k + "F", icon: "heart", color: on ? "primary" : "muted", ...(on ? label("Quitar de favoritas", "Remove from favorites") : label("Guardar en favoritas", "Add to favorites")), onPressed: ev("fav", list + "|" + x.id) },
  ], { gap: 12, padding: { x: 4, y: 8 }, radius: "medium", onTap: ev("play", list + "|" + x.id) });
}
function songList(songs, list, ranked) {
  const liked = new Set(favs().map((x) => x.id));
  return { type: "GridView", key: "g-" + list, columns: { compact: 1, medium: 2, expanded: 2 }, gap: 4, children: songs.slice(0, MAX_ROWS).map((x, i) => songRow(x, list, liked, ranked ? i + 1 : 0)) };
}
function card(prefix, x, onTap) {
  const k = safeKey(prefix + "-" + x.id);
  return col(k, [pic(k + "I", x.i, 120), text(k + "N", x.t, "p", { bold: true }), ...(x.a || x.d ? [text(k + "A", [x.a, x.d ? Math.floor(x.d / 60) + ":" + String(Math.floor(x.d % 60)).padStart(2, "0") : ""].filter(Boolean).join(" · "), "caption", { color: "muted" })] : [])], { w: 120, gap: 4, radius: "medium", onTap });
}
const songCards = (songs, list) => rail("r-" + safeKey(list), songs.slice(0, 10).map((x) => card(list, x, ev("play", list + "|" + x.id))));
const openArg = (type, x) => type + "|" + x.id + "|" + (x.q || x.t);

function artistCards(artists, list, ranked) {
  const liked = new Set(favArtists().map((x) => x.id));
  return rail("r-" + list, artists.map((x, n) => {
    const k = list + "-" + n, on = !!x.id && liked.has(x.id);
    return { type: "Stack", key: k, w: 120, radius: "large", background: "surface", onTap: ev("go", openArg("artist", x)), children: [
      col(k + "C", [pic(k + "I", x.i, 80, { radius: "full" }), text(k + "N", x.t, "p", { bold: true, textAlign: "center" }), ...(x.a ? [text(k + "A", x.a, "caption", { color: "muted", textAlign: "center" })] : [])], { gap: 8, padding: { x: 8, top: 16, bottom: 12 }, crossAxisAlignment: "center", w: 120 }),
      ...(ranked ? [{ type: "Badge", key: k + "R", text: String(n + 1), positioned: { left: 8, top: 72 } }] : []),
      ...(x.id ? [{ type: "IconButton", key: k + "F", icon: "heart", color: on ? "primary" : "muted", ...(on ? label("Dejar de seguir", "Unfollow") : label("Seguir artista", "Follow artist")), onPressed: ev("favArtist", list + "|" + n), positioned: { right: 0, top: 0 } }] : [])] };
  }));
}

function genreTile(g, n) {
  const k = "gen-" + n;
  return { type: "Stack", key: k, h: 80, radius: "medium", onTap: ev("go", openArg("genre", g)), children: [
    { type: "Image", key: k + "I", url: ART + "cat-" + (n % 8) + ".png", fit: "cover", h: 80, alt: "", positioned: FILL },
    text(k + "T", g.t, "h5", { bold: true, maxLines: 2, positioned: { left: 12, top: 12, right: 12 } })] };
}
const genreGrid = (genres) => ({ type: "GridView", key: "genres", columns: { compact: 2, medium: 4, expanded: 6 }, gap: 12, children: genres.map(genreTile) });

const playButtons = (k, list) => row(k, [
  { type: "ElevatedButton", key: k + "P", icon: "play", ...label("Escuchar", "Play"), onPressed: ev("playAll", list) },
  { type: "Button", variant: "secondary", key: k + "S", icon: "sync", ...label("Aleatorio", "Shuffle"), onPressed: ev("shuffle", list) }], { gap: 8 });

function hero(home) {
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
const spotlight = (songs) => ({ type: "PageView", key: "spot", h: 80, autoPlayMs: 6000, viewportFraction: { compact: 1, expanded: 0.5 }, padEnds: false, children: songs.slice(0, 5).map((x, n) => row("sp" + n, [
  text("sp" + n + "R", "#" + (n + 1), "h4", { bold: true, color: "primary", w: 40, textAlign: "center" }), pic("sp" + n + "I", x.i, 48),
  col("sp" + n + "C", [text("sp" + n + "N", x.t, "p", { bold: true }), text("sp" + n + "A", x.a || " ", "caption", { color: "muted" })], { flex: 1, gap: 4 }),
  { type: "Icon", key: "sp" + n + "P", name: "play", size: 24, color: "primary" }], { gap: 12, padding: { x: 12, y: 8 }, radius: "large", background: "surface", onTap: ev("play", "home|" + x.id) })) });

const failed = () => ({ type: "MaterialBanner", key: "fail", role: "error", ...tw("No se pudo cargar. Revisa tu conexión.", "Could not load. Check your connection."), action: { ...tw("Reintentar", "Retry", "label"), onTap: ev("retry") } });
const empty = (key, icon, title, body) => ({ type: "emptyState", key, icon, ...tw(title[0], title[1], "title"), ...tw(body[0], body[1]) });
const skeleton = () => [{ type: "Skeleton", key: "sk0", shape: "block", h: 240 }, ...[1, 2, 3, 4].map((i) => ({ type: "Skeleton", key: "sk" + i, shape: "block", h: 64 }))];

function searchField(st) {
  return { type: "TextField", key: "q", kind: "search", ...label("Buscar canción, artista o álbum", "Find a song, artist or album"), maxLength: 80, value: st.q || "", onChanged: "typing", onSubmitted: "search", trailingIcon: "search", ...tw("Buscar", "Search", "trailingLabel"), onTrailingTap: "search" };
}

function homeView(st) {
  const h = st.home;
  if (st.failed) return [failed()];
  if (!h) return skeleton();
  const heard = recents(), cats = recentCats().filter((c) => h.genres.some((g) => g.id === c.id));
  return [
    hero(h),
    ...(h.songs.length > 1 ? [spotlight(h.songs)] : []),
    { type: "TextButton", key: "goSearch", icon: "search", ...label("Buscar canción, artista o álbum", "Find a song, artist or album"), onPressed: ev("tab", "search") },
    ...(h.genres.length ? [rail("quick", [{ id: "favs", t: "Mis favoritas" }, ...h.genres].slice(0, 12).map((g, n) => ({ type: "TextButton", key: "qk" + n, ...(n ? { labelText: g.t } : { icon: "heart", ...label("Mis favoritas", "My favorites") }), onPressed: n ? ev("go", openArg("genre", g)) : ev("tab", "mine") })))] : []),
    ...(h.artists.length ? [section("art", "Artistas populares", "Popular artists", [artistCards(h.artists, "homeArtists", true)])] : []),
    ...(heard.length ? [section("rec", "Escuchadas recientemente", "Recently played", [songCards(heard, "recents")], ["Ver todas", "See all", ev("tab", "mine")])] : []),
    ...(h.songs.length ? [section("top", "Canciones más escuchadas", "Most played songs", [songList(h.songs.slice(0, 10), "home", true)], ["Ver todas", "See all", ev("go", "top||" + h.hero.t)])] : []),
    ...h.genres.slice(0, RAILS).filter((g) => (st.rails || {})[g.id] && st.rails[g.id].length).map((g, n) => section("rail" + n, g.t, g.t, [songCards(st.rails[g.id], "rail:" + g.id)], ["Ver todas", "See all", ev("go", openArg("genre", g))])),
    ...(cats.length ? [section("cats", "Tus categorías recientes", "Your recent categories", [rail("catsR", cats.map((g, n) => ({ type: "Button", variant: "secondary", key: "rc" + n, labelText: g.t, onPressed: ev("go", openArg("genre", g)) })))])] : []),
    ...(h.genres.length ? [section("gen", "Categorías", "Categories", [genreGrid(h.genres)])] : []),
  ];
}

const KINDS = [["songs", "Canciones", "Songs"], ["artists", "Artistas", "Artists"], ["albums", "Álbumes", "Albums"], ["playlists", "Playlists", "Playlists"]];
function resultsView(st) {
  const r = st.res, pick = st.kind || "all";
  if (r.failed) return [failed()];
  const found = KINDS.filter(([k]) => (r[k] || []).length);
  if (!found.length) return [empty("none", "search", ["Sin resultados", "No results"], ["Prueba con otro nombre.", "Try another name."])];
  const draw = {
    songs: (l) => songList(pick === "all" ? l.slice(0, 6) : l, "res"),
    artists: (l) => artistCards(l.slice(0, 20), "resArtists"),
    albums: (l) => rail("r-albums", l.slice(0, 20).map((x) => card("al", x, ev("go", openArg("album", x))))),
    playlists: (l) => rail("r-lists", l.slice(0, 20).map((x) => card("pl", x, ev("go", openArg("playlist", x))))),
  };
  return [
    { type: "SingleChildScrollView", key: "kindS", direction: "horizontal", children: [{ type: "Chips", key: "kind", value: found.some(([k]) => k === pick) ? pick : "all", onChanged: "kind", options: [{ value: "all", label: "Todo", labelEn: "All" }, ...found.map(([value, es, en]) => ({ value, label: es, labelEn: en }))] }] },
    ...found.filter(([k]) => pick === "all" || !found.some(([f]) => f === pick) || k === pick).map(([k, es, en]) => section("s-" + k, es, en, [draw[k](r[k])], k === "songs" && pick === "all" && r.songs.length > 6 ? ["Ver todas", "See all", ev("kind", "songs")] : null))];
}
function searchView(st) {
  const out = [searchField(st)];
  if ((st.sug || []).length) return [...out, col("sug", st.sug.map((t, n) => ({ type: "ListTile", key: "sg" + n, dense: true, title: t, leading: { type: "Icon", name: "search", color: "muted" }, onTap: ev("search", t) })))];
  if (st.res) return [...out, ...resultsView(st)];
  return [...out, ...(st.home && st.home.genres.length ? [section("gen", "Categorías", "Categories", [genreGrid(st.home.genres)])] : [])];
}

function mineView() {
  const liked = favs(), artists = favArtists(), heard = recents();
  if (!liked.length && !artists.length && !heard.length) return [empty("mineNone", "heart", ["Aquí va tu música", "Your music goes here"], ["Toca el corazón de una canción o un artista para guardarlo.", "Tap the heart on a song or artist to save it."])];
  return [
    ...(liked.length ? [{ type: "Stack", key: "favCard", radius: "large", children: [
      { type: "Image", key: "favBg", url: ART + "hero.png", fit: "cover", alt: "", positioned: FILL },
      col("favIn", [text("favT", "Favoritas", "h2", { bold: true, textEn: "Favorites" }), { type: "Text", key: "favN", style: "caption", ...tw(liked.length === 1 ? "1 canción" : liked.length + " canciones", liked.length === 1 ? "1 song" : liked.length + " songs") }, playButtons("favP", "favs")], { gap: 8, padding: 16 })] },
    songList(liked, "favs")] : []),
    ...(artists.length ? [section("myArt", "Artistas que sigues", "Artists you follow", [artistCards(artists, "favArtists")])] : []),
    ...(heard.length ? [section("rec", "Escuchadas recientemente", "Recently played", [songCards(heard, "recents")], ["Borrar", "Clear", ev("clearRecents")])] : []),
  ];
}

function detailView(st) {
  const d = st.detail;
  if (d.failed) return [failed()];
  if (d.loading) return skeleton();
  const round = d.type === "artist" ? { radius: "full" } : {};
  const kind = { artist: ["Artista", "Artist"], album: ["Álbum", "Album"], playlist: ["Playlist", "Playlist"], genre: ["Categoría", "Category"], top: ["Tendencias", "Trending"] }[d.type];
  return [
    { type: "Stack", key: "dHead", radius: "large", children: [
      { type: "Image", key: "dBg", url: ART + "hero.png", fit: "cover", alt: "", positioned: FILL },
      col("dIn", [row("dRow", [
        ...(d.i ? [pic("dI", d.i, 120, round)] : []),
        col("dTx", [{ type: "Text", key: "dK", style: "label", bold: true, ...tw(kind[0], kind[1]) }, text("dT", d.t, "h2", { bold: true, maxLines: 2 }), ...(d.a ? [text("dA", d.a, "caption", { maxLines: 2 })] : [])], { flex: 1, gap: 4 })], { gap: 16 }),
      ...(d.songs.length ? [playButtons("dP", "detail")] : [])], { gap: 16, padding: 16 })] },
    ...(d.songs.length ? [section("dSongs", d.type === "artist" ? "Canciones populares" : "Canciones", d.type === "artist" ? "Popular songs" : "Songs", [songList(d.songs, "detail", d.type === "top")], d.type === "artist" && !d.all ? ["Ver todas", "See all", ev("allSongs")] : null)]
      : [empty("dNone", "music", ["No hay canciones aquí", "No songs here"], ["Vuelve más tarde.", "Check back later."])]),
    ...((d.albums || []).length ? [section("dAlb", "Álbumes y sencillos", "Albums and singles", [rail("r-dAlb", d.albums.map((x) => card("da", x, ev("go", openArg("album", x)))))])] : []),
    ...((d.similar || []).length ? [section("dSim", "Artistas similares", "Similar artists", [artistCards(d.similar, "similar")])] : []),
  ];
}

function verifyView() {
  return [
    { type: "Stack", key: "vArt", h: 240, radius: "large", children: [
      { type: "Image", key: "vBg", url: ART + "hero.png", fit: "cover", alt: "", positioned: FILL },
      { type: "Image", key: "vD", url: ART + "disc.png", fit: "contain", alt: "", positioned: { top: 40, bottom: 40, left: 0, right: 0 } }] },
    { type: "Text", key: "vT", style: "h2", bold: true, ...tw("Un paso y suena la música", "One step and the music plays") },
    { type: "Text", key: "vS", style: "p", color: "muted", ...tw("Se abre una ventana, pasas un control de unos segundos y vuelves aquí. Te lo pediremos de nuevo cuando venza.", "A window opens, you pass a check of a few seconds and come back here. We'll ask again when it expires.") },
    { type: "ElevatedButton", key: "vB", icon: "lock", autofocus: true, ...label("Verificar", "Verify"), onPressed: ev("verificar") }];
}

export async function screen(ctx) {
  const st = (ctx && ctx.state) || {};
  const tab = st.tab || "home", d = !st.needsAuth && st.detail;
  const inner = !st.needsAuth && (d || tab !== "home");
  const body = st.needsAuth ? verifyView() : d ? detailView(st) : tab === "search" ? searchView(st) : tab === "mine" ? mineView() : homeView(st);
  return { type: "Scaffold", ...(pendingRail(st) ? { every: { ms: 1000, event: "tick" } } : {}), ...(inner ? { onBack: "back" } : {}),
    appBar: { type: "AppBar", mergeWithKinoBar: true, dense: true, divider: false,
      leading: { type: "IconButton", key: "close", icon: "arrow_back", ...label("Volver", "Back"), onPressed: inner ? ev("back") : { go: { close: true } } },
      title: { type: "Text", key: "brand", style: "h4", bold: true, text: "BettixMusic" } },
    ...(st.needsAuth ? {} : { bottomNavigationBar: { type: "NavigationBar", key: "tabs", value: tab, onChanged: "tab", items: [
      { key: "home", icon: "home", label: "Inicio", labelEn: "Home" }, { key: "search", icon: "search", label: "Buscar", labelEn: "Search" }, { key: "mine", icon: "heart", label: "Mi música", labelEn: "My music" }] } }),
    body: { type: "SingleChildScrollView", key: "body-" + (d ? d.type + "-" + (d.id || d.t).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60) : st.needsAuth ? "auth" : tab), flex: 1, gap: 24, crossAxisAlignment: "stretch",
      padding: { compact: { top: 8, bottom: 24, x: PAD.compact }, expanded: { top: 8, bottom: 32, x: PAD.expanded } }, children: body } };
}

// ---- Eventos ----
const orAuth = (e, state) => { kino.log("pantalla:", (e && e.message) || ""); return { state: isAuthError(e) ? { needsAuth: true } : state }; };

async function loadHome() {
  if (!cookieHeader()) return { state: { needsAuth: true } };
  try { return { state: { needsAuth: null, failed: null, home: await trending() } }; } catch (e) { return orAuth(e, { needsAuth: null, failed: true }); }
}

// Las filas de categoría llegan una por una después de dibujar el Inicio.
const pendingRail = (st) => (st.home && !st.needsAuth && !st.detail && (st.tab || "home") === "home" ? st.home.genres.slice(0, RAILS).find((g) => !(st.rails || {})[g.id]) : null);
async function nextRail(st) {
  const g = pendingRail(st);
  if (!g) return null;
  try { return { state: { rails: { ...st.rails, [g.id]: (await category(g.id)).slice(0, 8) } } }; } catch (e) { return orAuth(e, { rails: { ...st.rails, [g.id]: [] } }); }
}

async function loadDetail(type, id, name, home) {
  const base = { type, id, t: name };
  if (type === "top") return { ...base, songs: (home || (await trending())).songs };
  if (type === "genre") return { ...base, songs: await category(id) };
  if (type === "playlist") { const songs = songsOf((await apiGet(API + "playlist/" + enc(id))).songs); return { ...base, songs, i: songs[0] ? songs[0].i : "" }; }
  if (type === "album") {
    const a = (await apiGet(API + "album/" + enc(id))).album || {}, i = thumb(a.thumbnail, 300);
    return { ...base, t: str(a.title || a.name) || name, a: [str(a.artist), str(a.year)].filter(Boolean).join(" · "), i, songs: songsOf(listOf(a.songs).map((x) => ({ ...x, artist: x.artist || a.artist, thumbnail: x.thumbnail || i }))) };
  }
  if (!id) { // la lista de respaldo del servidor trae artistas sin id: se busca por nombre
    const hit = mapped(await searchIn("artists", name), artistOf).find((x) => x.id);
    if (!hit) return { ...base, songs: songsOf(await searchIn("songs", name)) };
    id = hit.id;
  }
  const a = (await apiGet(API + "artist/" + enc(id))).artist || {};
  return { type, id, t: str(a.name) || name, i: thumb(a.thumbnail, 300), songs: songsOf(a.topSongs), albums: mapped(a.albums, albumOf).slice(0, 15), similar: mapped(a.similarArtists, artistOf).slice(0, 12) };
}

async function open(st, arg) {
  const [type, id, ...rest] = arg.split("|"), name = rest.join("|");
  const cur = st.detail, trail = cur && !cur.failed ? [...(st.trail || []), [cur.type, cur.id, cur.t].join("|")].slice(-10) : st.trail || [];
  try {
    const detail = await loadDetail(type, id, name, st.home);
    detail.songs = detail.songs.slice(0, MAX_ROWS); // el estado de la pantalla admite 64 KB
    if (type === "genre") putFirst("cats", { id, t: name }, 6);
    return { state: { detail, trail } };
  } catch (e) { return orAuth(e, { detail: { type, id, t: name, failed: true, songs: [] }, trail }); }
}

async function search(st, q) {
  if (!q) return { state: { q: "", res: null, sug: null } };
  const all = await Promise.allSettled(KINDS.map(([k]) => searchIn(k, q)));
  const auth = all.find((x) => x.status === "rejected" && isAuthError(x.reason));
  if (auth) return { state: { needsAuth: true } };
  const [songs, artists, albums, playlists] = all.map((x) => (x.status === "fulfilled" ? x.value : []));
  return { state: { tab: "search", detail: null, trail: [], q, inputs: { q }, sug: null, kind: "all", res: { songs: songsOf(songs).slice(0, MAX_ROWS), artists: mapped(artists, artistOf).slice(0, 20), albums: mapped(albums, albumOf).slice(0, 20), playlists: mapped(playlists, playlistOf).slice(0, 20), failed: all.every((x) => x.status === "rejected") } } };
}

function listNamed(st, name) {
  const lists = { home: () => st.home && st.home.songs, detail: () => st.detail && st.detail.songs, res: () => st.res && st.res.songs, favs, recents,
    homeArtists: () => st.home && st.home.artists, resArtists: () => st.res && st.res.artists, similar: () => st.detail && st.detail.similar, favArtists };
  if (name.startsWith("rail:")) return listOf((st.rails || {})[name.slice(5)]);
  return listOf(lists[name] ? lists[name]() : []);
}

export async function screenEvent(e) {
  const st = (e && e.state) || {};
  const raw = e.value != null && typeof e.value !== "object" ? e.value : Array.isArray(e.value) ? e.value[0] : e.arg;
  const val = String(raw == null ? "" : raw).trim(), [list, id] = val.split("|");
  switch (e.name) {
    case "open": return loadHome();
    case "go": return open(st, val);
    case "tick": return nextRail(st);
    case "retry": {
      const d = st.detail;
      if (d) return open({ ...st, detail: null }, [d.type, d.id, d.t].join("|"));
      return st.tab === "search" && st.q ? search(st, st.q) : loadHome();
    }
    case "tab": return { state: { tab: val || "home", detail: null, trail: [] } };
    case "back": {
      const trail = [...(st.trail || [])], last = trail.pop();
      if (st.detail && last) { const r = await open({ ...st, detail: null, trail }, last); return { state: { ...r.state, trail } }; }
      return { state: st.detail ? { detail: null, trail: [] } : { tab: "home" } };
    }
    case "kind": return { state: { kind: val || "all" } };
    case "typing":
      if (val.length < 2) return { state: { sug: null } };
      try { return { state: { sug: listOf([]).concat(((await apiGet(API + "suggestions", { q: val })).results || []).map(str).filter(Boolean)).slice(0, 7) } }; } catch (x) { return orAuth(x, { sug: null }); }
    case "search": return search(st, val.slice(0, 80));
    case "play": { const l = listNamed(st, list), at = l.findIndex((x) => x.id === id); return startPlay(at < 0 ? [] : l.slice(at)); }
    case "playAll": return startPlay(listNamed(st, val));
    case "shuffle": return startPlay(shuffled(listNamed(st, val)));
    case "fav": {
      const x = listNamed(st, list).find((y) => y.id === id);
      return x ? { state: { favAt: Date.now() }, toast: toggle("favs", x, 200) ? tw("Guardada en favoritas.", "Added to favorites.") : tw("Quitada de favoritas.", "Removed from favorites.") } : null;
    }
    case "favArtist": {
      const x = listNamed(st, list)[Number(id)];
      return x && x.id ? { state: { favAt: Date.now() }, toast: toggle("favArtists", x, 100) ? tw("Ahora sigues a " + x.t + ".", "You follow " + x.t + " now.") : tw("Ya no sigues a " + x.t + ".", "You unfollowed " + x.t + ".") } : null;
    }
    case "allSongs":
      try { const songs = songsOf((await apiGet(API + "artist/" + enc(st.detail.id) + "/songs")).results); return { state: { detail: { ...st.detail, all: true, ...(songs.length ? { songs: songs.slice(0, MAX_ROWS) } : {}) } } }; } catch (x) { return orAuth(x, { detail: { ...st.detail, all: true } }); }
    case "clearRecents": write("recents", []); return { state: { favAt: Date.now() } };
    case "verificar": return { toast: await verifyWindow("verificado") };
    case "verificado": forgetRenewed(); return loadHome();
    default: return null;
  }
}

async function verifyWindow(thenEvent) {
  if (!kino.visualBrowser || !kino.visualBrowser.available)
    return tw("Este aparato no puede abrir la ventana. Pega la cookie en los ajustes del plugin.", "This device can't open the window. Paste the cookie in the plugin's settings.");
  try {
    const r = await kino.visualBrowser.open({
      url: WEB_BASE + "/",
      title: "Verificación",
      doneWhen: { cookies: ["bx_web"] },
      collect: { cookies: ["bx_web"], storeAs: { setting: "cookieHeader", format: "header", ...(thenEvent ? { thenEvent } : {}) } },
      userAgent: "browser",
      hide: VERIFY_HIDE,
      timeoutMs: 300000,
    });
    if (r.status === "done" && r.stored) { forgetRenewed(); return tw("Verificación lista.", "Verification done."); }
    if (r.status === "timeout") return tw("Se agotó el tiempo. Intenta de nuevo.", "Timed out. Try again.");
    return tw("No se completó la verificación.", "Verification not completed.");
  } catch (e) {
    kino.log("verificar falló", (e && e.message) || "");
    return tw("No se pudo abrir la verificación.", "Could not open the verification.");
  }
}

// La cookie renovada en oculto gana sobre la del ajuste: tras verificar hay que soltarla.
function forgetRenewed() { try { kino.storage.set("bxWeb", ""); } catch (e) { /* sin storage */ } }

// ==================== KINO: Inicio, búsqueda, reproducción, cola y letras ====================
export async function home() {
  return quietWithoutSession(async () => {
    const items = (await trending()).songs.map(itemOf);
    return items.length ? [{ id: "trending", title: "BettixMusic — Tendencias", items }] : [];
  });
}

export { kinoSearch as search };
async function kinoSearch(query) {
  const q = str(query && query.q);
  return q ? quietWithoutSession(async () => songsOf(await searchIn("songs", q)).map(itemOf)) : [];
}

export async function categories() {
  return quietWithoutSession(async () => (await trending()).genres.map((g) => ({ id: g.id, title: g.t.slice(0, 40), ref: "cat:" + g.id })));
}

export async function browse(ref) {
  return { items: (await category(String(ref).replace(/^cat:/, ""))).map(itemOf) };
}

function songId(ref) {
  const m = /^song:([A-Za-z0-9._~-]{1,120})$/.exec(String(ref));
  if (!m) throw kino.error("not_found", "ref no es una canción: " + String(ref).slice(0, 60));
  return m[1];
}

export async function episodes(ref) {
  const id = songId(ref);
  return { episodes: [{ season: 1, number: 1, ...trackOf(known(id) || { id, t: "Canción", a: "", i: "" }) }] };
}

export async function resolve(ref) {
  const id = songId(ref);
  const r = await withRenew(() => apiGet(API + "stream/" + id));
  if (!r || !r.streamUrl) throw kino.error("unavailable", "sin streamUrl para " + id);
  return { url: absUrl(r.streamUrl), headers: streamHeaders() };
}

// Al acabarse la cola: primero el resto de la lista que la persona abrió; después, canciones relacionadas.
export async function upNext({ current, queue } = {}) {
  try {
    const id = songId(current && current.ref), s = session(), at = s.songs.findIndex((x) => x.id === id);
    if (at >= 0 && !s.sent && at + 1 < s.songs.length) {
      write("session", { songs: s.songs, sent: true });
      return { tracks: s.songs.slice(at + 1, at + 51).map(trackOf) };
    }
    const heard = new Set([id, ...s.songs.map((x) => x.id), ...listOf(queue && queue.history).map((x) => String(x.ref).slice(5))]);
    const next = songsOf((await apiGet(API + "related/" + enc(id))).results).filter((x) => !heard.has(x.id)).slice(0, 25);
    write("session", { songs: [...s.songs, ...next].slice(-100), sent: true });
    return { tracks: next.map(trackOf) };
  } catch (e) {
    kino.log("upNext:", (e && e.message) || "");
    return { tracks: [] };
  }
}

export async function playerEvent(event) {
  const t = event && event.type === "trackChanged" && event.track;
  const id = t && /^song:(.+)$/.exec(String(t.ref));
  if (id) putFirst("recents", known(id[1]) || { id: id[1], t: str(t.title), a: str(t.artist), i: link(t.still) }, 40);
  return null;
}

const plain = (v) => str(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export async function lyrics(query) {
  const q = query || {}, yt = str(q.ids && q.ids.youtube);
  // Una canción abierta desde la pantalla puede llegar sin id: se reconoce por título entre lo que este plugin puso a sonar.
  const mine = [...session().songs, ...recents()].find((x) => (yt ? x.id === yt : plain(x.t) === plain(q.title) && (!q.artist || plain(x.a) === plain(q.artist))));
  const id = yt || (mine && mine.id);
  if (!id || !cookieHeader()) return null;
  const lines = (await apiGet(API + "lyrics/" + enc(id))).lyrics;
  const body = (Array.isArray(lines) ? lines : []).map((x) => (typeof x === "string" ? x : str(x && x.text))).join("\n").trim();
  return body ? { plain: body.slice(0, 20000), label: "Bettix" } : null;
}

export async function action(key) {
  if (key !== "verificar") return;
  return { message: (await verifyWindow()).text };
}
