// The whole plugin against real answers of YouTube Music, recorded once and trimmed (test/fixtures). No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { askRead } from "../sdk/kino-shim.mjs";
import { validate } from "../sdk/validate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = (n) => JSON.parse(readFileSync(join(root, "test/fixtures", n + ".json"), "utf8"));
const SONG = "ljAH6jNaApU", SIZE = 1200000;
const BYTES = Buffer.from(Array.from({ length: SIZE }, (_, i) => (i * 31 + (i >> 8)) % 256)); // the song, as the server has it
const KIND = { EgWKAQIIAWoMEA4QChADEAQQCRAF: "songs", EgWKAQIgAWoMEA4QChADEAQQCRAF: "artists", EgWKAQIYAWoMEA4QChADEAQQCRAF: "albums", "EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D": "playlists" };
const audio = (itag, mime, bitrate) => ({ itag, mimeType: mime, bitrate, contentLength: String(SIZE), approxDurationMs: "213061", url: `https://rr1.googlevideo.com/videoplayback?itag=${itag}&mime=audio` });
const PLAYER = { playabilityStatus: { status: "OK" }, streamingData: { expiresInSeconds: "21540", adaptiveFormats: [audio(140, 'audio/mp4; codecs="mp4a.40.2"', 131000), audio(249, 'audio/webm; codecs="opus"', 49000), audio(250, 'audio/webm; codecs="opus"', 66000), audio(251, 'audio/webm; codecs="opus"', 137000)] } };

/** YouTube, as recorded. [ctl]: `offline` has no internet, `down` answers 500 to everything, `player` what the player says, `cut` the itags it cuts. */
function youtube(ctl, asked) {
  return async (u, init) => {
    if (ctl.offline) throw Object.assign(new Error("no internet"), { code: "network" });
    const url = new URL(String(u));
    if (url.host.endsWith("googlevideo.com")) { asked.push("byte " + url.searchParams.get("itag")); const [, from, to] = /(\d+)-(\d+)/.exec(new Headers(init.headers).get("range")); return new Response(BYTES.subarray(Number(from), Number(to) + 1), { status: (ctl.cut || []).includes(Number(url.searchParams.get("itag"))) ? 403 : 206 }); }
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body.json, end = url.pathname.replace("/youtubei/v1/", "");
    const json = (v) => new Response(JSON.stringify(v), { status: ctl.down ? 500 : 200 });
    if (end === "player") { asked.push("player " + body.context.client.clientName); return json(ctl.player ? ctl.player(body.context.client.clientName) : PLAYER); }
    if (end === "visitor_id") { asked.push(end); return json({ responseContext: { visitorData: "visitante" } }); }
    const page = { FEmusic_charts: "charts", FEmusic_moods_and_genres: "moods", FEmusic_moods_and_genres_category: "genre" }[body.browseId]
      || (/^UC/.test(body.browseId) ? "artist" : /^MPRE/.test(body.browseId) ? "album" : /^MPLY/.test(body.browseId) ? "lyrics" : /^VLPL4/.test(body.browseId) ? "top" : "playlist");
    const name = { search: KIND[body.params], "music/get_search_suggestions": "suggestions", next: "next", browse: page }[end];
    asked.push(name);
    return json(fixture(name));
  };
}

async function run(fn, args = [], ctl = {}) {
  const asked = [], r = await validate(root, { run: fn, args, config: {}, fetchImpl: youtube(ctl, asked) });
  // The kit has no hidden page: the copy that needs it is the one thing it can not try.
  assert.deepEqual(r.problems.filter((x) => !/^resolve\("web:/.test(x)), []);
  assert.deepEqual(r.drops, []);
  return Object.assign(r.output, { asked });
}

// An open screen: keeps its state as Kino does and checks each drawing against Kino's limits.
async function app(ctl = {}) {
  const store = {}, asked = [], net = youtube(ctl, asked);
  globalThis.kino = {
    lang: "es-CO", pluginVersion: "0.4.0", log() {}, crypto: { hash: (a, s) => String(s), convert: (v, from, to) => Buffer.from(v, from).toString(to) }, error: (code, msg, o) => Object.assign(new Error(msg), { code, ...o }),
    storage: { get: (k) => store[k] ?? null, set: (k, v) => { store[k] = v; }, remove: (k) => { delete store[k]; } },
    browser: ctl.browser,
    fetch: async (u, o) => { const r = await net(u, o), b = Buffer.from(await r.arrayBuffer()); return { status: r.status, ok: r.ok, json: () => JSON.parse(b.toString()), base64: () => b.toString("base64") }; },
  };
  const p = await import("../plugin.js");
  let state = {};
  const press = async (name, arg, value) => {
    const r = (await p.screenEvent({ name, arg, value, state })) || {};
    state = { ...state, ...r.state };
    assert.ok(Buffer.byteLength(JSON.stringify(state)) < 65536, "state over 64 KB");
    return r;
  };
  const view = async () => {
    const tree = await p.screen({ state }), keys = [];
    let nodes = 0;
    (function walk(n) { if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== "object") return; if (n.type) { nodes++; if (n.key) keys.push(n.key); } Object.values(n).forEach(walk); })(tree);
    assert.ok(nodes < 600, "nodes: " + nodes);
    assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], "repeated keys");
    return JSON.stringify(tree);
  };
  return { p, store, asked, ctl, press, view, state: () => state };
}
const has = (v, ...texts) => { for (const t of texts) assert.ok(v.includes(t), t); };

test("Kino: Home, search, categories and one category", async () => {
  const home = await run("home");
  assert.equal(home[0].items[0].title, "Modita Antigua");
  assert.equal(home[0].items[0].artist, "Ryan Castro y SOG");
  const found = (await run("search", ["karol g"])).items;
  assert.equal(found[0].ref, "song:" + SONG);
  assert.equal(found[0].artist, "KAROL G, Judeline y rusowsky");
  const genres = await run("categories");
  assert.equal(genres[0].title, "Urbano");
  assert.ok((await run("browse", [genres[0].ref])).items.length > 3);
});

test("the Home is asked for once and then kept; an old one beats an error", async () => {
  const a = await app();
  await a.press("open");
  assert.deepEqual(a.asked.sort(), ["charts", "moods", "top"]);
  await a.press("open");
  await a.p.home();
  await a.p.categories();
  assert.equal(a.asked.length, 3);
  a.ctl.down = true;
  a.store.home = JSON.stringify({ ...JSON.parse(a.store.home), at: 0 });
  await a.press("open");
  has(await a.view(), "Modita Antigua");
});

test("a song: two requests after the visitor's, the best sound, and no Range of ours", async () => {
  const s = await run("resolve", ["song:" + SONG]);
  assert.deepEqual(s.asked, ["visitor_id", "player VISIONOS", "byte 251"]);
  assert.match(s.url, /itag=251/);
  assert.equal(Object.keys(s.headers).some((h) => /^range$/i.test(h)), false);
  assert.equal(s.durationMs, 213061);
  assert.match((await run("resolve", ["song:" + SONG], { cut: [251] })).url, /itag=250/);
});

test("a song played before asks nothing; a refused address is asked again", async () => {
  const a = await app();
  const first = await a.p.resolve("song:" + SONG), before = a.asked.length;
  assert.equal((await a.p.resolve("song:" + SONG)).url, first.url);
  assert.equal(a.asked.length, before);
  await a.p.resolve("song:" + SONG, { retry: true });
  assert.equal(a.asked.length, before + 2);
});

test("blocked: each client is asked once, then rests, and the hidden page gives the song", async () => {
  const a = await app({
    player: () => ({ playabilityStatus: { status: "LOGIN_REQUIRED" } }),
    browser: { capture: async () => ({ media: [{ url: "https://rr1.googlevideo.com/videoplayback?mime=audio%2Fwebm&ctier=A" }, { url: "https://rr1.googlevideo.com/videoplayback?mime=audio%2Fwebm&range=0-9&rn=1&itag=251&ump=1", headers: { Referer: "https://music.youtube.com/" } }] }) },
  });
  assert.equal((await a.p.resolve("song:" + SONG)).url, "https://rr1.googlevideo.com/videoplayback?mime=audio%2Fwebm&itag=251");
  assert.deepEqual(a.asked, ["visitor_id", "player VISIONOS", "player IOS"]);
  await a.p.resolve("song:AAAAAAAAAAA");
  assert.equal(a.asked.filter((x) => x.startsWith("player")).length, 2);
});

test("a song that is not available says so and does not rest the others", async () => {
  const a = await app({ player: () => ({ playabilityStatus: { status: "UNPLAYABLE", reason: "No disponible en tu país." } }) });
  await assert.rejects(() => a.p.resolve("song:" + SONG), (e) => e.code === "not_found" && /No disponible en tu país/.test(e.userMessage));
  a.ctl.player = null;
  assert.match((await a.p.resolve("song:AAAAAAAAAAA")).url, /itag=251/);
  await assert.rejects(() => a.p.resolve("vod:1"), /no es una canción/);
});

test("lyrics: by id, and by title for a song of ours", async () => {
  const a = await app();
  assert.match((await a.p.lyrics({ title: "x", artist: "", ids: { youtube: SONG } })).plain, /^¿Y mi baby\?/);
  assert.equal(await a.p.lyrics({ title: "Modita Antigua", artist: "Ryan Castro y SOG" }), null);
  await a.press("open");
  await a.press("play", "home|W069xaYzf2o");
  assert.ok(await a.p.lyrics({ title: "MODITA ANTIGUA", artist: "ryan castro y sog" }));
});

test("the Home is drawn whole, with the genre rows arriving by themselves", async () => {
  const a = await app();
  await a.view();
  await a.press("open");
  has(await a.view(), '"every"');
  for (let i = 0; i < 4; i++) { await a.press("tick"); await a.view(); }
  const g = a.state().home.genres[0];
  await a.press("go", `genre|${g.id}|${g.t}`);
  has(await a.view(), "Playlists");
  await a.press("back");
  for (const x of a.state().home.songs) await a.press("play", "home|" + x.id);
  const v = await a.view();
  assert.doesNotMatch(v, /"every"/);
  has(v, "Top diario de vídeos musicales en Colombia", "Artistas populares", "Diomedes Díaz", "Escuchadas recientemente", "Canciones más escuchadas", "Tus categorías recientes", "Urbano", "Vallenato", "3:18");
});

test("search, suggestions, and an artist, album and playlist", async () => {
  const a = await app();
  await a.press("open");
  await a.press("tab", undefined, "search");
  await a.press("typing", undefined, "ka");
  assert.equal(a.asked.includes("suggestions"), false);
  await a.press("typing", undefined, "karol");
  has(await a.view(), "karol g baby wow");
  await a.press("search", "karol g");
  for (const k of ["all", "songs", "artists", "albums", "playlists"]) { await a.press("kind", undefined, [k]); await a.view(); }
  await a.press("go", "artist|UC7n3gWRN0vQzgiOKc51aZ4w|KAROL G");
  has(await a.view(), "Artistas similares", "Álbumes y sencillos", "Ver todas", "BbY WOW");
  await a.press("allSongs");
  has(await a.view(), "Guaya Guaya");
  await a.press("go", "album|MPREb_gtAqZBtFDvm|x");
  has(await a.view(), "KAROL G · 2026", "Te llevas To", "NO ME ARREPIENTO DE SENTIR TANTO");
  await a.press("go", "playlist|VLRDCLAK5uy_lM94XXowHJpx6zExfintoS34TTV321rdI|Calentura");
  has(await a.view(), "Calentura");
  await a.press("back");
  assert.equal(a.state().detail.type, "album");
  await a.press("back");
  await a.press("back");
  assert.equal(a.state().detail, null);
  assert.equal(a.state().tab, "search");
});

test("favourites and history", async () => {
  const a = await app();
  await a.press("open");
  const [, two, three] = a.state().home.songs;
  await a.press("fav", "home|" + two.id);
  await a.press("favArtist", "homeArtists|1");
  await a.press("play", "home|" + three.id);
  await a.press("tab", undefined, "mine");
  has(await a.view(), two.t, "Artistas que sigues", three.t);
  await a.press("fav", "favs|" + two.id);
  assert.equal((await a.view()).includes(two.t), false);
});

test("the queue: the rest of the list, then songs like it, never one already heard", async () => {
  const a = await app();
  await a.press("open");
  const songs = a.state().home.songs;
  assert.equal((await a.press("play", "home|" + songs[1].id)).go.play.ref, "song:" + songs[1].id);
  const rest = await a.p.upNext({ current: { ref: "song:" + songs[1].id } });
  assert.deepEqual(rest.tracks.map((t) => t.ref), songs.slice(2).map((x) => "song:" + x.id));
  const more = await a.p.upNext({ current: { ref: "song:" + SONG }, queue: { history: [{ ref: "song:ma0vrnYgGRs" }] } });
  assert.ok(more.tracks.length > 2);
  assert.equal(more.tracks.some((t) => ["song:ma0vrnYgGRs", "song:" + SONG].includes(t.ref)), false);
});

// A song starts, after the one before was heard for a while; what the plugin leaves going on is waited for.
async function starts(a, id) {
  a.store.changedAt = "0";
  await a.p.playerEvent({ type: "trackChanged", track: { ref: "song:" + id, title: "x" } });
  for (let n = -1; n !== a.asked.length;) { n = a.asked.length; await new Promise((r) => setTimeout(r, 30)); }
}
const parts = (a) => Object.keys(a.store).filter((k) => k.startsWith("a:"));

test("offline: the next songs are saved while one plays, and they sound without internet", async () => {
  const a = await app();
  await a.press("open");
  const songs = a.state().home.songs;
  await a.press("play", "home|" + songs[0].id);
  await starts(a, songs[0].id);
  assert.equal(parts(a).length, 6); // two songs, three parts each
  await a.press("tab", undefined, "mine");
  has(await a.view(), "Listas para escuchar sin conexión", songs[1].t, songs[2].t);
  assert.match((await a.p.resolve("song:" + songs[1].id)).url, /itag=251/); // with internet, the best sound
  a.ctl.offline = true;
  const s = await a.p.resolve("song:" + songs[1].id), manifest = JSON.parse(readFileSync(join(root, "kino-plugin.json"), "utf8"));
  assert.equal(s.source, "plugin");
  const heard = [];
  for (let at = 0; at < s.size; at += 524288) heard.push(await askRead(a.p, manifest, s, at, 524288));
  assert.ok(Buffer.concat(heard).equals(BYTES));
  for (const [at, n] of [[4096, 1048576], [0, 1048576], [1048576, 1048576], [524288 - 4096, 8192]]) assert.ok((await askRead(a.p, manifest, s, at, n)).equals(BYTES.subarray(at, at + n)), at + "+" + n);
  await assert.rejects(() => a.p.resolve("song:" + songs[5].id));
  const more = await a.p.upNext({ current: { ref: "song:AAAAAAAAAAA" }, queue: { history: [] } });
  assert.deepEqual(more.tracks, []); // both are in the list being heard
  a.store.session = "{}";
  assert.deepEqual((await a.p.upNext({ current: { ref: "song:AAAAAAAAAAA" } })).tracks.map((t) => t.ref).sort(), [songs[1], songs[2]].map((x) => "song:" + x.id).sort());
  await a.press("clearSaved");
  assert.equal(parts(a).length, 0);
});

test("offline: jumping from song to song saves nothing, and the room has an end", async () => {
  const a = await app();
  await a.press("open");
  const songs = a.state().home.songs;
  await a.press("play", "home|" + songs[0].id);
  await starts(a, songs[0].id);
  const before = a.asked.length;
  await a.p.playerEvent({ type: "trackChanged", track: { ref: "song:" + songs[2].id, title: "x" } });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(a.asked.length, before);
  const many = Array.from({ length: 24 }, (_, i) => ({ ...songs[0], id: "song" + String(i).padStart(7, "0") }));
  a.store.session = JSON.stringify({ songs: many });
  for (const x of many) await starts(a, x.id);
  const kept = JSON.parse(a.store.saved);
  assert.equal(kept.length, 9); // nine of 1.2 MB in 11.5 MB
  assert.equal(parts(a).length, 27);
  assert.ok(Object.entries(a.store).reduce((n, [k, v]) => n + k.length + v.length, 0) < 16777216);
  assert.equal(kept[0].id, many[23].id);
});

test("the Home and my music stay inside Kino's limits with everything full", async () => {
  const a = await app();
  await a.press("open");
  const some = (n, x) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: "full" + String(i).padStart(7, "0"), t: "Nombre " + i, a: "Artista", i: "https://i.ytimg.com/x.jpg", ...x })));
  Object.assign(a.store, { favs: some(200), favArtists: some(100), recents: some(40), saved: some(9, { size: 10, got: 10 }) });
  await a.press("tab", undefined, "mine");
  await a.view();
  const home = { ...a.state().home, songs: JSON.parse(some(50, { d: 200 })), artists: JSON.parse(some(10)) }, first = home.genres.slice(0, 4).map((g) => g.id);
  a.store.cats = JSON.stringify(home.genres.slice(0, 6));
  a.store.home = JSON.stringify({ at: Date.now(), lang: "es-CO", home, rails: Object.fromEntries(first.map((id) => [id, home.songs.slice(0, 8)])) });
  await a.press("tab", undefined, "home");
  await a.press("open");
  for (let i = 0; i < 4; i++) await a.press("tick");
  assert.equal(Object.keys(a.state().rails).length, 4);
  await a.view();
});

test("a failure offers to try again, on the Home and in a search", async () => {
  const a = await app({ down: true });
  await a.press("open");
  has(await a.view(), '"event":"retry"');
  await a.press("search", "karol g");
  has(await a.view(), '"event":"retry"');
  a.ctl.down = false;
  await a.press("retry");
  has(await a.view(), "BbY WOW");
});

test("plugin.js is what src/ builds to", async () => {
  const { buildText } = await import("../scripts/build.mjs");
  assert.equal(readFileSync(join(root, "plugin.js"), "utf8"), await buildText());
});
