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

// Envuelve una llamada: si lanza auth_required intenta renovar en oculto y reintenta una vez.
async function withRenew(fn) {
  if (kino.config.get("probarOculto")) await renewHidden("forzado");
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

// ==================== EXPORTS ====================

// Section: vista de sección con pestañas (Tendencias / Géneros).
export async function section({ tab } = {}) {
  const tabs = [
    { id: "inicio", label: "Tendencias" },
    { id: "generos", label: "Géneros" },
  ];
  const chosen = tab === "generos" ? "generos" : "inicio";
  if (chosen === "generos") {
    const row = async (g) => ({ id: g.id, title: g.title, ref: "cat:" + g.id, items: (await browse("cat:" + g.id)).items });
    // El primero va solo: si la sesión venció, la renueva una vez y no ocho en paralelo.
    const first = await row(GENRES[0]);
    const rest = await Promise.all(GENRES.slice(1).map((g) => row(g).catch(() => null)));
    return { tabs, tab: chosen, rows: [first, ...rest].filter((x) => x && x.items.length) };
  }
  const r = await withRenew(() => apiGet("api/music/trending"));
  const data = (r && r.data) || {};
  const songs = (data.songs || []).map(toSong).filter(Boolean);
  const rows = songs.length ? [{ id: "trending", title: "Tendencias", items: songs }] : [];
  const answer = { tabs, tab: chosen, rows };
  if (songs.length) answer.hero = { title: songs[0].title, text: songs[0].artist, image: songs[0].poster };
  return answer;
}

// Home: array de filas (protocolo de Kino: home devuelve array directo, no { rows }).
export async function home() { return quietWithoutSession(homeRows); }

async function homeRows() {
  const r = await withRenew(() => apiGet("api/music/trending"));
  const data = (r && r.data) || {};
  const songs = (data.songs || []).map(toSong).filter(Boolean);
  if (!songs.length) return [];
  return [{ id: "trending", title: "BettixMusic — Tendencias", items: songs }];
}

// Search: recibe { q, type, ... } (protocolo Kino).
export async function search(query) {
  const q = (typeof query === "string" ? query : (query && query.q) || "").trim();
  if (!q) return [];
  return quietWithoutSession(async () => extractSongs(await withRenew(() => apiGet("api/music/search", { q }))).map(toSong).filter(Boolean));
}

// Categories: géneros para la vista de Explorar.
export async function categories() {
  return GENRES.map((g) => ({ id: g.id, title: g.title, ref: "cat:" + g.id }));
}

// Browse: canciones de un género.
export async function browse(ref) {
  const slug = ref.startsWith("cat:") ? ref.slice(4) : ref;
  const r = await withRenew(() => apiGet("api/music/category/" + encodeURIComponent(slug)));
  return { items: extractSongs(r).map(toSong).filter(Boolean) };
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

// Action: solo "verificar" (abrir visualBrowser para pasar el Turnstile y obtener bx_web).
export async function action(key) {
  if (key !== "verificar") return;
  if (!kino.visualBrowser || !kino.visualBrowser.available) {
    return { message: "Este aparato no puede abrir la ventana. Entra a cinebetix.com en un navegador, copia la cookie bx_web y pégala en el campo de abajo." };
  }
  try {
    const r = await kino.visualBrowser.open({
      url: WEB_BASE + "/",
      title: "Verificación",
      doneWhen: { cookies: ["bx_web"] },
      collect: { cookies: ["bx_web"], storeAs: { setting: "cookieHeader", format: "header" } },
      userAgent: "browser",
      hide: VERIFY_HIDE,
      timeoutMs: 300000,
    });
    if (r.status === "done" && r.stored) {
      try { kino.storage.set("bxWeb", ""); } catch (e) { /* sin storage */ } // la renovada en oculto taparía la nueva
      return { message: "Verificado ✓ Ya puedes usar BettixMusic." };
    }
    if (r.status === "timeout") return { message: "Se agotó el tiempo. Intenta de nuevo." };
    return { message: "No se completó la verificación." };
  } catch (e) {
    return { message: "No se pudo abrir la verificación: " + ((e && e.message) || "error") };
  }
}
