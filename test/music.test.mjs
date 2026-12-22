// Tests de BettixMusic: home, search, browse, episodes, resolve.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validate } from "../sdk/validate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const SONG = { id: "JseJETvMtHY", title: "BAILE INoLVIDABLE", artist: "Bad Bunny", duration: 0, thumbnail: "https://yt3.googleusercontent.com/abc=w300-h300-l90-rj" };

const TRENDING = JSON.stringify({
  success: true,
  data: {
    hero: { title: "Top 50", subtitle: "Lo más sonado", badge: "TOP 50", cover: "https://yt3.googleusercontent.com/abc=w600-h600-l90-rj", firstSong: SONG },
    songs: [SONG, { id: "ljAH6jNaApU", title: "BbY WOW", artist: "KAROL G", duration: 0, thumbnail: "https://yt3.googleusercontent.com/xyz=w300-h300-l90-rj" }],
  },
});
const SEARCH = JSON.stringify({ success: true, data: { songs: [SONG] } });
const CATEGORY = JSON.stringify({ success: true, data: { songs: [SONG] } });
const STREAM = JSON.stringify({ success: true, streamUrl: "/api/music/cached/JseJETvMtHY?v=2", cached: true, quality: "Máxima Calidad" });

const SESSION = { cookieHeader: "bx_web=prueba" };

function server() {
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(String(url));
    const u = new URL(url);
    if (u.pathname === "/api/music/trending") return new Response(TRENDING, { status: 200, headers: { "content-type": "application/json" } });
    if (u.pathname === "/api/music/search") return new Response(SEARCH, { status: 200, headers: { "content-type": "application/json" } });
    if (u.pathname.startsWith("/api/music/category/")) return new Response(CATEGORY, { status: 200, headers: { "content-type": "application/json" } });
    if (u.pathname.startsWith("/api/music/stream/")) return new Response(STREAM, { status: 200, headers: { "content-type": "application/json" } });
    return new Response("{}", { status: 404 });
  };
  return { fetchImpl, asked };
}

async function run(fn, args, config, fetchImpl) {
  const r = await validate(root, { run: fn, args, config: config || {}, fetchImpl });
  if (r.problems && r.problems.length) throw new Error(r.problems.join("; "));
  return r.output;
}

test("home devuelve fila de tendencias", async () => {
  const { fetchImpl, asked } = server();
  const result = await run("home", [], SESSION, fetchImpl);
  // home() devuelve array de filas directamente (protocolo Kino)
  assert.ok(Array.isArray(result) && result.length > 0, "debe tener rows");
  assert.strictEqual(result[0].id, "trending");
  assert.ok(result[0].items.length >= 2, "al menos 2 canciones");
  assert.ok(asked.some(u => u.includes("/api/music/trending")));
});

test("home mapea campos de canción", async () => {
  const { fetchImpl } = server();
  const result = await run("home", [], SESSION, fetchImpl);
  const song = result[0].items[0];
  assert.strictEqual(song.id, "JseJETvMtHY");
  assert.strictEqual(song.ref, "song:JseJETvMtHY");
  assert.strictEqual(song.title, "BAILE INoLVIDABLE");
  assert.strictEqual(song.artist, "Bad Bunny");
  assert.strictEqual(song.kind, "music");
  assert.ok(song.poster && song.poster.includes("yt3.googleusercontent.com"));
});

test("search devuelve canciones", async () => {
  const { fetchImpl, asked } = server();
  const result = await run("search", ["shakira"], SESSION, fetchImpl);
  assert.ok(Array.isArray(result.items) && result.items.length > 0);
  assert.ok(result.items[0].kind === "music");
  assert.ok(asked.some(u => u.includes("/api/music/search")));
});

test("browse devuelve canciones del género", async () => {
  const { fetchImpl, asked } = server();
  const result = await run("browse", ["cat:urbano"], {}, fetchImpl);
  assert.ok(Array.isArray(result.items) && result.items.length > 0);
  assert.ok(asked.some(u => u.includes("/api/music/category/urbano")));
});

test("browse funciona sin prefijo cat:", async () => {
  const { fetchImpl } = server();
  const result = await run("browse", ["urbano"], {}, fetchImpl);
  assert.ok(Array.isArray(result.items) && result.items.length > 0);
});

test("episodes devuelve un único episodio para una canción", async () => {
  const { fetchImpl } = server();
  const result = await run("episodes", ["song:JseJETvMtHY"], {}, fetchImpl);
  assert.ok(Array.isArray(result.episodes));
  assert.strictEqual(result.episodes.length, 1);
  assert.strictEqual(result.episodes[0].ref, "song:JseJETvMtHY");
});

test("resolve llama a /api/music/stream/{id} y devuelve URL absoluta", async () => {
  const { fetchImpl, asked } = server();
  const result = await run("resolve", ["song:JseJETvMtHY"], {}, fetchImpl);
  assert.ok(result.url, "debe tener url");
  assert.ok(result.url.startsWith("https://cinebetix.com/api/music/cached/"), `URL inesperada: ${result.url}`);
  assert.ok(result.headers && result.headers["User-Agent"], "debe mandar User-Agent");
  assert.ok(asked.some(u => u.includes("/api/music/stream/JseJETvMtHY")));
});

test("resolve con ref inválido lanza not_found", async () => {
  const { fetchImpl } = server();
  await assert.rejects(() => run("resolve", ["vod:123"], {}, fetchImpl), /not_found/i);
});

test("section muestra tendencias con portada y una fila por género", async () => {
  const { fetchImpl } = server();
  const inicio = await run("section", [], {}, fetchImpl);
  assert.strictEqual(inicio.rows[0].items.length, 2);
  assert.strictEqual(inicio.hero.text, "Bad Bunny");
  assert.ok(inicio.hero.image);
  const generos = await run("section", ["generos"], {}, fetchImpl);
  assert.ok(generos.rows.length > 1);
  assert.ok(generos.rows.every((r) => r.items.length && r.ref.startsWith("cat:")));
});

test("section no oculta el error si la sesión falla", async () => {
  const denied = async () => new Response("{}", { status: 401 });
  await assert.rejects(() => run("section", [], {}, denied));
  await assert.rejects(() => run("section", ["generos"], {}, denied));
});

test("sin sesión o con la sesión vencida, home y search quedan vacíos sin error", async () => {
  const denied = async () => new Response("{}", { status: 401 });
  for (const config of [{}, SESSION]) {
    assert.deepStrictEqual(await run("home", [], config, denied), []);
    assert.deepStrictEqual((await run("search", ["x"], config, denied)).items, []);
  }
});

test("home sí avisa si el servidor falla", async () => {
  await assert.rejects(() => run("home", [], SESSION, async () => new Response("{}", { status: 500 })));
});

test("verificar descarta la cookie vieja y confirma", async () => {
  const store = { bxWeb: "bx_web=vieja" };
  globalThis.kino = {
    storage: { get: (k) => store[k], set: (k, v) => { store[k] = v; } },
    visualBrowser: { available: true, open: async () => ({ status: "done", stored: true }) },
  };
  const { action } = await import("../plugin.js");
  assert.match((await action("verificar")).message, /Verificado/);
  assert.strictEqual(store.bxWeb, "");
});
