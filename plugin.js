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

// ==================== MÚSICA ====================
// Track shape: { id, title, artist, duration, thumbnail }
//   id        → YouTube video ID (11 chars) — se usa en /api/music/stream/{id}
//   thumbnail → yt3.googleusercontent.com (CDN público, sin cookie)

function toSong(x) {
  if (!x || !x.id) return null;
  const s = { id: x.id, ref: "song:" + x.id, title: x.title || x.id, kind: "music" };
  if (x.artist) s.artist = x.artist;
  if (x.thumbnail) s.poster = x.thumbnail;
  if (x.duration && x.duration > 0) s.runtimeMinutes = Math.max(1, Math.round(x.duration / 60));
  return s;
}

// Extrae el array de canciones de distintas formas de respuesta que puede devolver la API.
function extractSongs(r) {
  const d = r && r.data;
  if (!d) return [];
  if (Array.isArray(d)) return d;
  if (Array.isArray(d.songs)) return d.songs;
  if (Array.isArray(d.items)) return d.items;
  if (Array.isArray(d.results)) return d.results;
  return [];
}

// shortcut: géneros hardcodeados (sin endpoint /api/music/categories conocido aún).
const GENRES = [
  { id: "urbano", title: "Urbano" },
  { id: "pop", title: "Pop" },
  { id: "rock", title: "Rock" },
  { id: "salsa", title: "Salsa" },
  { id: "bachata", title: "Bachata" },
  { id: "romantica", title: "Romántica" },
  { id: "electronica", title: "Electrónica" },
  { id: "latin", title: "Latina" },
];

// Canciones de una búsqueda, de un género o, sin ninguno, las tendencias.
async function songsFor({ q, cat }) {
  const r = q ? await apiGet("api/music/search", { q })
    : await apiGet(cat ? "api/music/category/" + encodeURIComponent(cat) : "api/music/trending");
  return extractSongs(r).map(toSong).filter(Boolean);
}

// ==================== PANTALLA ====================
const TOP = "top";
const MAX_SONGS = 60; // Kino admite 600 nodos por pantalla
const tw = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });

function songRow(s) {
  const k = "s-" + s.id;
  return { type: "Row", key: k, gap: 12, padding: 8, radius: "medium", background: "surface", crossAxisAlignment: "center",
    onTap: { go: { play: { ref: s.ref, kind: "music", id: s.id, title: s.title } } }, children: [
      { type: "Image", key: k + "I", ...(s.poster ? { url: s.poster } : {}), w: 64, h: 64, aspect: "1:1", fit: "cover", radius: "small", alt: "",
        fallback: { type: "Icon", key: k + "F", name: "music", size: 32, color: "muted" } },
      { type: "Column", key: k + "T", flex: 1, gap: 4, crossAxisAlignment: "start", children: [
        { type: "Text", key: k + "N", style: "p", bold: true, maxLines: 1, text: s.title },
        ...(s.artist ? [{ type: "Text", key: k + "A", style: "caption", color: "muted", maxLines: 1, text: s.artist }] : [])] },
      { type: "Icon", key: k + "P", name: "play", size: 24, color: "primary" }] };
}

function bodyOf(st) {
  if (st.needsAuth) return [
    { type: "emptyState", key: "auth", icon: "lock", ...tw("Verifica para escuchar", "Verify to listen", "title"), ...tw("Se abre una ventana, pasas un control de unos segundos y vuelves aquí.", "A window opens, you pass a check of a few seconds and come back here.") },
    { type: "ElevatedButton", key: "authB", icon: "lock", ...tw("Verificar", "Verify", "labelText"), onPressed: { event: "verificar" } }];
  const pick = st.pick || TOP;
  const list = st.failed
    ? [{ type: "MaterialBanner", key: "fail", role: "error", ...tw("No se pudo cargar. Revisa tu conexión.", "Could not load. Check your connection."), action: { ...tw("Reintentar", "Retry", "label"), onTap: { event: "retry" } } }]
    : !st.songs ? [1, 2, 3, 4, 5].map((i) => ({ type: "Skeleton", key: "sk" + i, shape: "block", h: 80 }))
      : st.songs.length ? [{ type: "GridView", key: "songs-" + (st.q ? "q" : pick), columns: { compact: 1, medium: 2, expanded: 3 }, gap: 8, children: st.songs.map(songRow) }]
        : [{ type: "emptyState", key: "none", icon: "music", ...tw("No hay canciones aquí", "No songs here", "title"), ...tw("Prueba con otra búsqueda u otro género.", "Try another search or genre.") }];
  return [
    { type: "TextField", key: "q", kind: "search", ...tw("Buscar canción o artista", "Find a song or artist", "labelText"), maxLength: 80, value: st.q || "", onSubmitted: "search", trailingIcon: "search", ...tw("Buscar", "Search", "trailingLabel"), onTrailingTap: "search" },
    { type: "SingleChildScrollView", key: "catS", direction: "horizontal", children: [{ type: "Chips", key: "cat", ...(st.q ? {} : { value: pick }), onChanged: "cat",
      options: [{ value: TOP, label: "Tendencias", labelEn: "Trending" }, ...GENRES.map((g) => ({ value: g.id, label: g.title }))] }] },
    ...list];
}

async function load({ q = "", pick = TOP }) {
  if (!cookieHeader()) return { state: { needsAuth: true } };
  const base = { needsAuth: null, failed: null, q, pick };
  try { return { state: { ...base, songs: (await songsFor({ q, cat: pick === TOP ? "" : pick })).slice(0, MAX_SONGS) } }; } catch (e) {
    kino.log("pantalla: falló", q ? "búsqueda" : pick, (e && e.message) || "");
    if (isAuthError(e)) return { state: { needsAuth: true } };
    return { state: { ...base, songs: [], failed: !(e && (e.code === "not_found" || e.kinoCode === "not_found")) } };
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

// ==================== EXPORTS ====================

export async function screen(ctx) {
  const st = (ctx && ctx.state) || {};
  return { type: "Scaffold",
    appBar: { type: "AppBar", mergeWithKinoBar: true, dense: true, divider: false,
      leading: { type: "IconButton", key: "close", icon: "arrow_back", ...tw("Volver", "Back", "labelText"), onPressed: { go: { close: true } } },
      title: { type: "Text", key: "brand", style: "h4", bold: true, text: "BettixMusic" } },
    body: { type: "SingleChildScrollView", key: "body", flex: 1, gap: 16, crossAxisAlignment: "stretch",
      padding: { compact: { top: 8, bottom: 24, start: 16, end: 16 }, expanded: { top: 8, bottom: 32, start: 48, end: 48 } }, children: bodyOf(st) } };
}

export async function screenEvent(ev) {
  const st = (ev && ev.state) || {};
  const raw = ev.value != null ? ev.value : ev.arg;
  const val = String((Array.isArray(raw) ? raw[0] : raw) || ""); // Chips puede mandar su elección como lista de uno
  switch (ev.name) {
    case "open": return load({});
    case "retry": return load(st);
    case "cat": return load({ pick: val || st.pick });
    case "search": return load({ q: val.trim(), pick: st.pick });
    case "verificar": return { toast: await verifyWindow("verificado") };
    case "verificado": forgetRenewed(); return load(st);
    default: return null;
  }
}


// Home: array de filas (protocolo de Kino: home devuelve array directo, no { rows }).
export async function home() { return quietWithoutSession(homeRows); }

async function homeRows() {
  const songs = await songsFor({});
  return songs.length ? [{ id: "trending", title: "BettixMusic — Tendencias", items: songs }] : [];
}

// Search: recibe { q, type, ... } (protocolo Kino).
export async function search(query) {
  const q = (typeof query === "string" ? query : (query && query.q) || "").trim();
  if (!q) return [];
  return quietWithoutSession(async () => songsFor({ q }));
}

// Categories: géneros para la vista de Explorar.
export async function categories() {
  return GENRES.map((g) => ({ id: g.id, title: g.title, ref: "cat:" + g.id }));
}

// Browse: canciones de un género.
export async function browse(ref) {
  const slug = ref.startsWith("cat:") ? ref.slice(4) : ref;
  return { items: await songsFor({ cat: slug }) };
}

// Episodes: una canción individual tiene un solo episodio (ella misma).
// Si en el futuro se soportan álbumes/playlists, ampliar aquí.
export async function episodes(ref) {
  if (!ref.startsWith("song:")) throw kino.error("not_found", "ref no es una canción: " + String(ref).slice(0, 60));
  const id = ref.slice(5);
  // La canción sirve como contenedor de un único track.
  return {
    episodes: [{ season: 1, number: 1, ref, title: "Escuchar" }],
  };
}

// Resolve: obtiene la URL de stream de audio.
export async function resolve(ref) {
  if (!ref.startsWith("song:")) throw kino.error("not_found", "ref no es una canción: " + String(ref).slice(0, 60));
  const id = ref.slice(5);
  const r = await withRenew(() => apiGet("api/music/stream/" + id));
  if (!r || !r.streamUrl) throw kino.error("unavailable", "sin streamUrl para " + id);
  // streamUrl es relativo (/api/music/cached/{id}?v=2) → hacerlo absoluto.
  return { url: absUrl(r.streamUrl), headers: streamHeaders() };
}

export async function action(key) {
  if (key !== "verificar") return;
  return { message: (await verifyWindow()).text };
}
