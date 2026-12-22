// Las respuestas imitan las formas que lee la web de Cinebetix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validate } from "../sdk/validate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SESSION = { cookieHeader: "bx_web=prueba" };
const pic = (n) => "https://yt3.googleusercontent.com/" + n + "x".repeat(120) + "=w300-h300-l90-rj";
const song = (n) => ({ id: "video" + String(n).padStart(6, "0"), title: "Canción " + n, artist: "Artista " + (n % 7), duration: 189, thumbnail: pic("s" + n) });
const songs = (from, n) => Array.from({ length: n }, (_, i) => song(from + i));
const GENRES = ["reggaeton", "pop", "rock", "salsa", "bachata", "romantica"];
const ROUTES = {
  trending: { data: { hero: { title: "Top 50", subtitle: "Lo más sonado de los artistas destacados", badge: "TOP 50", cover: pic("hero") }, songs: songs(1, 49),
    artists: Array.from({ length: 12 }, (_, i) => ({ ...(i === 3 ? { query: "Sin Id" } : { id: "UC" + i }), name: "Artista " + i, avatar: pic("a" + i), genre: "Urbano / Trap" })),
    genres: [{ id: "all", label: "Tendencias", icon: "fa-fire" }, ...GENRES.map((id) => ({ id, label: "🎧 " + id }))] } },
  "category/": { data: { songs: songs(100, 40) } },
  suggestions: { results: ["karol g", "karol g provenza"] },
  "search/artists": { results: [{ id: "UC1", name: "KAROL G", thumbnail: pic("k") }] },
  "search/albums": { results: [{ id: "AL1", title: "Tropicoqueta", artist: "KAROL G", year: 2025, thumbnail: pic("t") }] },
  "search/playlists": { results: [{ id: "PL1", name: "Lo mejor", author: "Bettix", thumbnail: pic("p") }] },
  search: { results: songs(200, 30) },
  "stream/": { streamUrl: "/api/music/cached/video000001?v=2" },
  "related/": { results: songs(300, 30) },
  "lyrics/": { lyrics: ["Primera línea", "", "Segunda línea"] },
  "album/": { album: { id: "AL1", title: "Tropicoqueta", artist: "KAROL G", year: 2025, thumbnail: pic("t"), songs: songs(400, 20).map(({ thumbnail, artist, ...x }) => x) } },
  "playlist/": { songs: songs(500, 80) },
  "artist/": { artist: { name: "KAROL G", thumbnail: pic("k"), topSongs: songs(600, 5), albums: [{ id: "AL1", title: "Tropicoqueta", year: 2025, thumbnail: pic("t") }], similarArtists: [{ id: "UC2", name: "Shakira", thumbnail: pic("z") }] } },
};
function answer(u, status) {
  const p = new URL(String(u)).pathname.replace("/api/music/", "");
  if (p.endsWith("/songs")) return new Response(JSON.stringify({ success: true, results: songs(700, 90) }), { status });
  const key = Object.keys(ROUTES).find((k) => (k.endsWith("/") ? p.startsWith(k) : p === k));
  return new Response(JSON.stringify(key ? { success: true, ...ROUTES[key] } : {}), { status: key ? status : 404 });
}

async function run(fn, args = [], config = SESSION, status = 200) {
  const r = await validate(root, { run: fn, args, config, fetchImpl: async (u) => answer(u, status) });
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.drops, []);
  return r.output;
}

// Una pantalla abierta: guarda el estado como Kino y valida cada dibujo con el kit.
async function app({ cookie = "bx_web=x" } = {}) {
  const store = {}, asked = [];
  const ctl = { status: 200, cookie };
  globalThis.kino = {
    config: { get: () => ctl.cookie }, storage: { get: (k) => store[k], set: (k, v) => { store[k] = v; } }, log() {},
    error: (code, msg) => Object.assign(new Error(msg), { code }),
    visualBrowser: { available: true, open: async () => ({ status: "done", stored: true }) },
    fetch: async (u) => { asked.push(new URL(u).pathname.replace("/api/music/", "")); return answer(u, ctl.status); },
  };
  const p = await import("../plugin.js");
  let state = {};
  const press = async (name, arg, value) => {
    const r = (await p.screenEvent({ name, arg, value, state })) || {};
    state = { ...state, ...r.state };
    assert.ok(Buffer.byteLength(JSON.stringify(state)) < 65536, "el estado pasa de 64 KB");
    return r;
  };
  const view = async () => {
    const tree = await p.screen({ state });
    let nodes = 0;
    const keys = [];
    (function walk(n) { if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== "object") return; if (n.type) { nodes++; if (n.key) keys.push(n.key); } Object.values(n).forEach(walk); })(tree);
    assert.ok(nodes < 600, "nodos: " + nodes);
    assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], "claves repetidas");
    return JSON.stringify(tree);
  };
  return { p, store, asked, ctl, press, view, state: () => state };
}

test("Kino: inicio, búsqueda, categorías y categoría", async () => {
  const home = await run("home");
  assert.equal(home[0].items.length, 49);
  assert.equal(home[0].items[0].kind, "music");
  assert.equal((await run("search", ["karol"])).items.length, 30);
  assert.deepEqual((await run("categories")).map((c) => c.id), GENRES);
  assert.equal((await run("browse", ["cat:pop"])).items.length, 40);
});

test("Kino: canción y stream", async () => {
  assert.equal((await run("episodes", ["song:video000001"])).episodes[0].ref, "song:video000001");
  const s = await run("resolve", ["song:video000001"]);
  assert.equal(s.url, "https://cinebetix.com/api/music/cached/video000001?v=2");
  assert.ok(s.headers["User-Agent"]);
  await assert.rejects(() => validate(root, { run: "resolve", args: ["vod:1"], config: SESSION, fetchImpl: async (u) => answer(u, 200) }).then((r) => { if (r.problems.length) throw new Error(r.problems[0]); }), /not_found/);
});

test("Kino: sin sesión o vencida no hay error en Inicio ni búsqueda", async () => {
  for (const [config, status] of [[{}, 200], [SESSION, 401]]) {
    assert.deepEqual(await run("home", [], config, status), []);
    assert.deepEqual((await run("search", ["x"], config, status)).items, []);
  }
});

test("letras: por id y por título", async () => {
  const a = await app();
  assert.equal((await a.p.lyrics({ title: "x", artist: "", ids: { youtube: "video000001" } })).plain, "Primera línea\n\nSegunda línea");
  assert.equal(await a.p.lyrics({ title: "Canción 1", artist: "Artista 1" }), null);
  await a.press("open");
  await a.press("play", "home|video000001");
  assert.ok((await a.p.lyrics({ title: "CANCION 1", artist: "artista 1" })).plain);
});

test("pantalla: verificar y cargar", async () => {
  const a = await app({ cookie: "" });
  await a.press("open");
  assert.match(await a.view(), /"event":"verificar"/);
  assert.deepEqual(a.asked, []);
  a.ctl.cookie = "bx_web=y";
  a.store.bxWeb = "bx_web=vieja";
  assert.match((await a.press("verificar")).toast.text, /lista/);
  assert.equal(a.store.bxWeb, "");
  await a.press("verificado");
  assert.match(await a.view(), /Top 49/);
});

test("pantalla: Inicio completo, con filas de categoría que llegan solas", async () => {
  const a = await app();
  await a.view();
  await a.press("open");
  assert.match(await a.view(), /"every"/);
  for (let i = 0; i < 4; i++) { await a.press("tick"); await a.view(); }
  await a.press("go", "genre|pop|Pop");
  await a.press("back");
  for (const x of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) await a.press("play", "home|" + song(x).id);
  const v = await a.view();
  assert.doesNotMatch(v, /"every"/);
  for (const t of ["Artistas populares", "Urbano / Trap", "Escuchadas recientemente", "Canciones más escuchadas", "Tus categorías recientes", "Categorías", "reggaeton", "3:09"]) assert.ok(v.includes(t), t);
});

test("pantalla: buscar, sugerencias y abrir artista, álbum y playlist", async () => {
  const a = await app();
  await a.press("open");
  await a.press("tab", undefined, "search");
  await a.press("typing", undefined, "karol");
  assert.match(await a.view(), /karol g provenza/);
  await a.press("search", "karol g");
  for (const k of ["all", "songs", "artists", "albums", "playlists"]) { await a.press("kind", undefined, [k]); await a.view(); }
  await a.press("go", "artist|UC1|KAROL G");
  assert.match(await a.view(), /Artistas similares/);
  await a.press("allSongs");
  await a.view();
  await a.press("go", "album|AL1|Tropicoqueta");
  assert.match(await a.view(), /KAROL G · 2025/);
  await a.press("go", "playlist|PL1|Lo mejor");
  await a.view();
  await a.press("back");
  assert.equal(a.state().detail.type, "album");
  await a.press("back");
  await a.press("back");
  assert.equal(a.state().detail, null);
  assert.equal(a.state().tab, "search");
  await a.press("go", "artist||Sin Id");
  assert.equal(a.state().detail.t, "KAROL G");
});

test("pantalla: favoritos e historial", async () => {
  const a = await app();
  await a.press("open");
  await a.press("fav", "home|video000002");
  await a.press("favArtist", "homeArtists|1");
  await a.press("play", "home|video000003");
  await a.press("tab", undefined, "mine");
  const v = await a.view();
  for (const t of ["Canción 2", "Artistas que sigues", "Canción 3"]) assert.ok(v.includes(t), t);
  await a.press("fav", "favs|video000002");
  assert.doesNotMatch(await a.view(), /Canción 2/);
});

test("cola: sigue la lista y luego relacionadas sin repetir", async () => {
  const a = await app();
  await a.press("open");
  assert.equal((await a.press("play", "home|video000005")).go.play.ref, "song:video000005");
  const one = await a.p.upNext({ current: { ref: "song:video000005" } });
  assert.equal(one.tracks[0].ref, "song:video000006");
  assert.equal(one.tracks.length, 44);
  const two = await a.p.upNext({ current: { ref: "song:video000049" } });
  assert.equal(two.tracks[0].ref, "song:video000300");
});

test("pantalla: un fallo ofrece Reintentar", async () => {
  const a = await app();
  a.ctl.status = 500;
  await a.press("open");
  assert.match(await a.view(), /"event":"retry"/);
  a.ctl.status = 200;
  await a.press("retry");
  assert.match(await a.view(), /Top 49/);
});
