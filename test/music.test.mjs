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
    if (url.host === "lrc.red") { asked.push("lrc.red"); return new Response(url.pathname.endsWith(".ttml") ? readFileSync(join(root, "test/fixtures/lrcred.ttml")) : JSON.stringify({ hits: ctl.noWords || ctl.noTimes ? [] : [{ isrc: "USUM72600001", title: "BbY WOW", artist: "KAROL G, Judeline & rusowsky", duration: 226.1 }] }), { status: 200 }); }
    if (url.host === "lrclib.net") { asked.push("lrclib"); return new Response(JSON.stringify(ctl.noTimes ? [] : fixture("lrclib")), { status: 200 }); }
    if (url.host.endsWith("googlevideo.com")) { asked.push("byte " + url.searchParams.get("itag")); const [, from, to] = /(\d+)-(\d+)/.exec(new Headers(init.headers).get("range")); return new Response(BYTES.subarray(Number(from), Number(to) + 1), { status: (ctl.cut || []).includes(Number(url.searchParams.get("itag"))) ? 403 : 206 }); }
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body.json, end = url.pathname.replace("/youtubei/v1/", "");
    const json = (v) => new Response(JSON.stringify(v), { status: ctl.down ? 500 : 200 });
    if (end === "player") { asked.push("player " + body.context.client.clientName); return json(ctl.player ? ctl.player(body.context.client.clientName) : PLAYER); }
    if (end === "visitor_id") { asked.push(end); return json({ responseContext: { visitorData: "visitante" } }); }
    const page = { FEmusic_charts: "charts", FEmusic_moods_and_genres: "moods", FEmusic_moods_and_genres_category: "genre", FEmusic_new_releases_albums: "nuevos" }[body.browseId]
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

const HEIGHTS = [16, 24, 32, 40, 48, 64, 80, 96, 120, 160, 200, 240, 320, 400, 480, 560, 640];
// An open screen: keeps its state as Kino does and checks each drawing against Kino's limits.
async function app(ctl = {}) {
  const store = {}, asked = [], net = youtube(ctl, asked);
  globalThis.kino = {
    lang: "es-CO", pluginVersion: "0.4.0", log() {}, crypto: { hash: (a, s) => String(s), convert: (v, from, to) => Buffer.from(v, from).toString(to) }, error: (code, msg, o) => Object.assign(new Error(msg), { code, ...o }),
    storage: { get: (k) => store[k] ?? null, set: (k, v) => { store[k] = v; }, remove: (k) => { delete store[k]; } },
    browser: ctl.browser,
    ai: ctl.ai && { ask: async (q) => { asked.push("ai"); return ctl.ai(q); } },
    fetch: async (u, o) => { const r = await net(u, o), b = Buffer.from(await r.arrayBuffer()); return { status: r.status, ok: r.ok, json: () => JSON.parse(b.toString()), text: () => b.toString(), base64: () => b.toString("base64") }; },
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
    const tree = await p.screen({ state, device: ctl.tv ? "tv" : "phone", size: ctl.tv ? { width: 960, height: 540 } : { width: 393, height: 850 }, insets: { top: 32, bottom: 0 }, caps: ["immersive", "drawing", "fonts"], installed: {} }), keys = [];
    let nodes = 0;
    (function walk(n) { if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== "object") return; if (n.type) { nodes++; if (n.key) keys.push(n.key); } Object.values(n).forEach(walk); })(tree);
    assert.ok(nodes < 600, "nodes: " + nodes);
    // Kino drops a whole node whose height is not one of its own.
    (function sizes(n) { if (Array.isArray(n)) return n.forEach(sizes); if (!n || typeof n !== "object") return; for (const k of ["h", "w"]) if (typeof n[k] === "number" && n.type) assert.ok(HEIGHTS.includes(n[k]), n.key + " " + k + " " + n[k]); Object.values(n).forEach(sizes); })(tree);
    assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], "repeated keys");
    return JSON.stringify(tree);
  };
  return { p, store, asked, ctl, press, view, state: () => state };
}
const homeOf = (a) => JSON.parse(a.store.home).home;
/** The person hears these songs, one after the other, each for [seconds]. */
async function hears(a, songs, seconds = 120) {
  for (const x of songs) {
    a.store.memory && (a.store.memory = JSON.stringify(((m) => { m.log = m.log.map((l) => [l[0], l[1] - seconds, l[2]]); return m; })(JSON.parse(a.store.memory))));
    await a.p.playerEvent({ type: "trackChanged", track: { ref: "song:" + x.id, title: x.t, artist: x.a } });
    for (let n = -1; n !== a.asked.length;) { n = a.asked.length; await new Promise((r) => setTimeout(r, 15)); }
  }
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
  await a.press("skip");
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

test("lyrics: with the time of each word; else of each line; else YouTube's text; by id or by the title of a song of ours", async () => {
  const a = await app();
  const ask = { title: "BbY WOW", artist: "KAROL G", durationMs: 226000, ids: { youtube: SONG } }, k = await a.p.lyrics(ask);
  assert.equal(k.label, "lrc.red");
  assert.deepEqual(k.synced[0], { ms: 415, endMs: 1856, text: "¿Y mi baby?", words: [{ ms: 415, endMs: 696, text: "¿Y " }, { ms: 696, endMs: 979, text: "mi " }, { ms: 979, endMs: 1856, text: "baby?" }] });
  for (const l of k.synced) { assert.equal(l.words.map((x) => x.text).join("").trim(), l.text); assert.ok(l.words.every((x, n) => !n || x.ms >= l.words[n - 1].ms)); }
  assert.notEqual((await a.p.lyrics({ ...ask, durationMs: 240000 })).label, "lrc.red"); // another cut of the song
  a.ctl.noWords = true;
  const w = await a.p.lyrics(ask);
  assert.equal(w.label, "LRCLIB");
  assert.ok(w.synced.length >= 2 && w.synced[0].ms < w.synced[1].ms);
  a.ctl.noTimes = true;
  assert.match((await a.p.lyrics({ title: "x", artist: "", ids: { youtube: SONG } })).plain, /^¿Y mi baby\?/);
  assert.equal(await a.p.lyrics({ title: "Modita Antigua", artist: "Ryan Castro y SOG" }), null);
  await a.press("open");
  await a.press("play", "home|W069xaYzf2o");
  assert.ok(await a.p.lyrics({ title: "MODITA ANTIGUA", artist: "ryan castro y sog" }));
});

test("the first time: artists from here, by genre or by name; each pick brings others like it, and the stations start from them", async () => {
  const a = await app();
  has(await a.view(), "Skeleton");
  await a.press("open");
  const people = homeOf(a).artists;
  has(await a.view(), "gusta oír?", "Elige al menos uno", people[0].t, "Urbano");
  await a.press("firstFind", undefined, "karol g");
  has(await a.view(), "Bad Bunny");
  await a.press("pick", "UC7n3gWRN0vQzgiOKc51aZ4w");
  has(await a.view(), "Armar mis emisoras", '"every"');
  await a.press("tick");
  const v = await a.view();
  assert.doesNotMatch(v, /"every"/);
  has(v, "Mau y Ricky"); // like KAROL G, next to her
  await a.press("firstKind", undefined, homeOf(a).genres[0].id);
  has(await a.view(), "KAROL G"); // still picked, whatever is on show
  assert.ok(a.state().pool.every((x) => /^UC/.test(x.id)));
  await a.press("pick", a.state().pool[0].id);
  await a.press("pick", a.state().pool[0].id);
  assert.equal(a.state().picked.length, 1);
  const n = a.asked.length;
  await a.press("picked");
  assert.deepEqual(a.asked.slice(n), ["next"]); // its songs were brought with the pick; these are others like them
  assert.ok(JSON.parse(a.store.similar).list.length > 8);
  has(await a.view(), "Casi seguro te gusta", "por los artistas que elegiste", '"immersive":true');
  assert.match((await a.press("station", "new")).go.play.ref, /^song:/);
});

test("what is heard teaches: similar songs are looked for in the background and the next Home says why", async () => {
  const a = await app();
  await a.press("open");
  const songs = homeOf(a).songs;
  await hears(a, [songs[0], songs[1], songs[0], songs[1], songs[0], songs[1]]);
  assert.equal(a.asked.filter((x) => x === "next").length, 2); // one a song, and a song once
  const before = a.asked.length, v = await a.view();
  assert.equal(a.asked.length, before); // the Home is drawn with no request
  has(v, "Porque oíste a Ryan Castro", "AMARGURA", "Mezcla de Ryan Castro", "Pones a".slice(1).toLowerCase());
  assert.match(v, /En las (mañanas|tardes|noches) pones a/);
  await hears(a, [songs[2], songs[3], songs[4]], 3); // jumping: nothing is looked for
  assert.equal(a.asked.filter((x) => x === "next").length, 2);
  await a.press("page", "memory");
  has(await a.view(), "A qué horas oyes música", "Olvidar: ");
});

test("«No más» and a rule leave songs out; «Me gusta» keeps one and looks for more; all can be forgotten", async () => {
  const a = await app({ ai: async () => ({ ok: true, text: '{"words":["amargura"],"artists":[]}' }) });
  await a.press("open");
  const songs = homeOf(a).songs;
  await hears(a, [songs[0], songs[1], songs[0]]);
  has(await a.view(), "AMARGURA");
  await a.press("teach", undefined, "No me pongas AMARGURA");
  assert.equal((await a.view()).includes("AMARGURA"), false);
  assert.deepEqual((await a.p.playerSlot()).items.map((x) => x.label), ["Me gusta", "No más"]);
  const played = [];
  globalThis.kino.player = { queue: { list: async () => ({ upcoming: [{ queueId: "q7" }] }), playAt: async (id) => { played.push(id); } } };
  await a.p.playerSlotAction({ id: "less" });
  assert.deepEqual(played, ["q7"]); // and on to the next one
  await a.press("page", "memory");
  has(await a.view(), "Menos de Modita Antigua", "No me pongas AMARGURA");
  const n = a.asked.length;
  await a.p.playerSlotAction({ id: "more" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(a.asked.length, n + 1);
  assert.equal((await a.p.playerSlot()).items[0].label, "Guardada");
  await a.press("forget", "rule:0");
  await a.press("forgetAll");
  assert.equal(a.state().page, null);
  has(await a.view(), "Lo que suena aquí");
});

test("the AI gives names and only songs that exist are shown; a station can be kept and changed", async () => {
  let seen;
  const a = await app({ ai: async (q) => { seen = q; return { ok: true, text: 'Claro:\n```json\n{"kind":"mix","name":"Carretera de noche","why":"Empieza tranquila","songs":[{"t":"BbY WOW","a":"KAROL G","w":"Para abrir"},{"t":"Canción inventada","a":"Nadie","w":"x"}]}\n```' }; } });
  await a.press("open");
  await a.press("ask", undefined, "algo para manejar de noche");
  const v = await a.view(), mix = a.state().ask.mix;
  has(v, "Carretera de noche", "Para abrir", "algo para manejar de noche");
  assert.equal(v.includes("inventada"), false);
  a.ctl.ai = async () => ({ ok: true, text: '{"kind":"mix","name":"Solo ella","why":"x","songs":[{"t":"Una que no existe","a":"KAROL G","w":"no va"}]}' });
  await a.press("ask", undefined, "algo de ella");
  assert.equal(a.state().ask.mix.songs[0].w, undefined); // a real one of hers, without the reason of the invented one
  has(await a.view(), "Solo ella");
  a.ctl.ai = async (q) => { seen = q; return { ok: true, text: '{"kind":"mix","name":"Carretera de noche","why":"Empieza tranquila","songs":[{"t":"BbY WOW","a":"KAROL G","w":"Para abrir"}]}' }; };
  await a.press("ask", undefined, "algo para manejar de noche");
  assert.equal(mix.songs[0].id, SONG);
  assert.ok(mix.songs.length > 4);
  await a.press("keep");
  await a.press("back");
  has(await a.view(), "Carretera de noche");
  await a.press("ask", "+Más movida");
  has(seen.prompt, "Más movida");
  a.ctl.ai = async () => ({ ok: false, error: "rate_limited" });
  await a.press("ask", undefined, "otra cosa");
  has(await a.view(), "No me salió nada con eso");
});

test("playlists: made, filled from a song's options, copied from an album, and emptied", async () => {
  const a = await app();
  a.store.favs = JSON.stringify([{ id: SONG, t: "x", a: "y" }]);
  await a.press("open");
  const [one, two] = homeOf(a).songs;
  await a.press("song", "home|" + one.id);
  has(await a.view(), one.t, "Escuchar parecidas", "Ir a Ryan Castro", "Agregar a una lista");
  await a.press("newList", undefined, "Para el viaje");
  assert.equal(a.state().page, null);
  await a.press("song", "home|" + two.id);
  const id = JSON.parse(a.store.lists)[0].id;
  assert.match((await a.press("addTo", id)).toast.text, /Agregada/);
  await a.press("song", "home|" + two.id);
  assert.match((await a.press("addTo", id)).toast.text, /Ya estaba/);
  await a.press("tab", undefined, "mine");
  has(await a.view(), "Tus listas", "Para el viaje", "2 canciones");
  await a.press("go", "mine|" + id + "|Para el viaje");
  has(await a.view(), one.t, two.t, "Borrar lista");
  assert.equal((await a.press("playAll", "detail")).go.play.ref, "song:" + one.id);
  await a.press("song", "detail|" + one.id);
  has(await a.view(), "Quitar de «Para el viaje»");
  await a.press("songOut");
  assert.equal((await a.view()).includes(one.t), false);
  await a.press("song", "detail|" + two.id);
  assert.match((await a.press("songRadio")).go.play.ref, /^song:/);
  await a.press("back");
  await a.press("dropList");
  assert.equal(JSON.parse(a.store.lists).length, 0);
  await a.press("go", "album|MPREb_gtAqZBtFDvm|x");
  await a.press("copyList");
  assert.ok(JSON.parse(a.store.lists)[0].songs.length > 3);
});

test("the icon on the Home screen: offered once on a phone, always in the settings, and never on a TV", async () => {
  const a = await app();
  assert.equal((await a.press("open")).ui, undefined); // nobody it knows yet: first the artists
  has(await a.view(), '"key":"pin"'); // drawn before it is opened
  assert.deepEqual((await a.press("skip")).ui, [{ open: "pin" }]);
  has(await a.view(), "Pon el ícono de Music en tu celular", "data:image/webp", '"onPressed":{"ui":[{"close":"pin"}],"go":{"addShortcut":true}}', '"onPressed":{"ui":[{"close":"pin"}]}');
  assert.equal((await a.press("open")).ui, undefined);
  await a.press("page", "memory");
  has(await a.view(), "Ajustes", "Poner el ícono de Music en el celular", "Lo que sé de ti");
  const old = await app(); // who was here before gets it on opening
  old.store.favs = JSON.stringify([{ id: SONG, t: "BbY WOW", a: "KAROL G", i: "https://i.ytimg.com/x.jpg" }]);
  assert.deepEqual((await old.press("open")).ui, [{ open: "pin" }]);
  const tv = await app({ tv: true });
  globalThis.kino.device = "tv";
  assert.equal((await tv.press("skip")).ui, undefined);
  await tv.press("open");
  has(await tv.view(), "Emisoras", "Buscar", "Mi música");
  assert.doesNotMatch(await tv.view(), /NavigationBar/); // its sections are at the top of the page
  await tv.press("tab", "search");
  has(await tv.view(), '"key":"tab-search"', "Canción, artista o álbum");
  await tv.press("page", "memory");
  assert.doesNotMatch(await tv.view(), /addShortcut/);
});

test("where you were: an album and its song called the same are one, the last one, and each says what it is", async () => {
  const a = await app();
  await a.press("open");
  await a.press("go", "album|MPREb_gtAqZBtFDvm|x");
  await a.press("skip");
  const name = a.state().detail.t;
  await a.press("go", "artist|UC7n3gWRN0vQzgiOKc51aZ4w|KAROL G");
  await a.press("tab", undefined, "home");
  has(await a.view(), "Álbum", "Artista");
  await new Promise((r) => setTimeout(r, 5));
  a.store.recents = JSON.stringify([{ id: SONG, t: name.toLowerCase(), a: "KAROL G", i: "https://i.ytimg.com/x.jpg", at: Date.now() + 5 }]);
  const v = await a.view();
  assert.equal(v.split('"key":"qk').length - 1, 2 * 6); // two tiles: the song, and the artist
  assert.equal(v.includes('"textEn":"Album"'), false);
});

test("the Home's rows: what plays in the country until it knows the person, then what is near the artists they hear", async () => {
  const a = await app();
  await a.press("open");
  await a.press("skip");
  has(await a.view(), "Lo más escuchado aquí", "Los que más suenan aquí");
  const KAROL = "UC7n3gWRN0vQzgiOKc51aZ4w", song = { id: SONG, t: "BbY WOW", a: "KAROL G", p: KAROL, i: "https://i.ytimg.com/x.jpg", d: 200 };
  a.store.recents = JSON.stringify([song]);
  await a.p.playerEvent({ type: "trackChanged", track: { ref: "song:" + SONG, title: song.t, artist: song.a } });
  for (let n = 0; n < 4; n++) await a.press("tick");
  const v = await a.view(), page = JSON.parse(a.store.tastes)[KAROL], n = a.asked.length;
  has(v, "Lo más escuchado de KAROL G", "Artistas para ti", page.similar[0].t, "Discos para ti", "KAROL G · " + page.albums[0].a, "Listas para ti", page.playlists[0].t);
  for (const t of ["Lo más escuchado aquí", "Los que más suenan aquí", "Listas para cada rato", "Recién salido"]) assert.ok(!v.includes(t), t);
  await a.press("tick");
  assert.equal(a.asked.length, n); // a page a week
  assert.equal((await a.press("play", "best|" + page.songs[1].id)).go.play.ref, "song:" + page.songs[1].id);
  await a.press("forgetAll");
  assert.equal(a.store.tastes, "{}");
});

test("the rest of the Home arrives by itself, with one new album an artist", async () => {
  const a = await app();
  a.store.favs = JSON.stringify([{ id: SONG, t: "x", a: "y" }]);
  await a.press("open");
  has(await a.view(), '"every"');
  await a.press("tick"); await a.press("tick");
  const v = await a.view(), news = JSON.parse(a.store.home).more.news;
  assert.doesNotMatch(v, /"every"/);
  assert.equal(new Set(news.map((x) => x.a)).size, news.length);
  has(v, "Recién salido", "Grupo Firme", "¿Cómo vienes hoy?", "Calma", "Explora", "Urbano", "Lo más escuchado aquí", "Diomedes Díaz", "Listas para cada rato");
  const g = homeOf(a).genres[0];
  await a.press("go", `genre|${g.id}|${g.t}`);
  has(await a.view(), "Playlists");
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
  let n = a.asked.length;
  for (const k of ["songs", "artists", "albums", "playlists", "all"]) { await a.press("kind", undefined, [k]); await a.view(); }
  assert.equal(a.asked.length, n); // all of it was brought already
  await a.press("kind", undefined, ["albums"]);
  n = a.asked.length;
  await a.press("search", undefined, "karol");
  assert.deepEqual(a.asked.slice(n), ["albums"]); // one kind, one request
  has(await a.view(), "NO ME ARREPIENTO DE SENTIR TANTO");
  await a.press("kind", undefined, ["all"]);
  assert.equal(a.asked.length, n + 4);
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
  const [, two, three] = homeOf(a).songs;
  await a.press("fav", "home|" + two.id);
  await a.press("go", "artist|UC7n3gWRN0vQzgiOKc51aZ4w|KAROL G");
  await a.press("favArtist");
  await a.press("play", "home|" + three.id);
  await a.press("tab", undefined, "mine");
  has(await a.view(), two.t, "Artistas que sigues", three.t);
  await a.press("fav", "favs|" + two.id);
  assert.equal((await a.view()).includes(two.t), false);
});

test("the queue: the rest of the list, then songs like it, never one already heard", async () => {
  const a = await app();
  await a.press("open");
  const songs = homeOf(a).songs;
  assert.equal((await a.press("play", "home|" + songs[1].id)).go.play.ref, "song:" + songs[1].id);
  const rest = await a.p.upNext({ current: { ref: "song:" + songs[1].id } });
  assert.deepEqual(rest.tracks.map((t) => t.ref), songs.slice(2).map((x) => "song:" + x.id));
  const more = await a.p.upNext({ current: { ref: "song:" + SONG }, queue: { history: [{ ref: "song:ma0vrnYgGRs" }] } });
  assert.ok(more.tracks.length > 2);
  assert.equal(more.tracks.some((t) => ["song:ma0vrnYgGRs", "song:" + SONG].includes(t.ref)), false);
});

const parts = (a) => Object.keys(a.store).filter((k) => k.startsWith("a:"));

test("offline: the next songs are saved while one plays, and they sound without internet", async () => {
  const a = await app();
  await a.press("open");
  const songs = homeOf(a).songs;
  await a.press("play", "home|" + songs[0].id);
  await hears(a, [songs[3], songs[0]]);
  assert.equal(parts(a).length, 6); // two songs, three parts each
  assert.ok(JSON.parse(a.store["ly:" + songs[1].id]).plain); // and their lyrics
  await a.press("tab", undefined, "mine");
  has(await a.view(), "Sin conexión", songs[1].t, songs[2].t);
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
  const songs = homeOf(a).songs;
  await a.press("play", "home|" + songs[0].id);
  await hears(a, [songs[3], songs[0]]);
  const before = a.asked.length;
  await hears(a, [songs[2]], 2);
  assert.equal(a.asked.length, before);
  const many = Array.from({ length: 24 }, (_, i) => ({ ...songs[0], id: "song" + String(i).padStart(7, "0") }));
  a.store.session = JSON.stringify({ songs: many });
  await hears(a, many);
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
  const all = JSON.parse(some(40, { d: 200 })), now = Math.floor(Date.now() / 1000), song = Object.fromEntries(all.map((x, n) => [x.id, { ...x, a: "Artista " + (n % 8) }]));
  a.store.memory = JSON.stringify({ log: Array.from({ length: 400 }, (_, n) => [all[n % 40].id, now - n * 3000, 1]), songs: song, made: Array.from({ length: 8 }, (_, n) => ({ id: "m" + n, name: "Emisora " + n, why: "x", look: "sky", songs: all.slice(0, 24) })), rules: [], less: [], more: [], picks: [] });
  a.store.similar = JSON.stringify({ seen: {}, list: Array.from({ length: 240 }, (_, n) => ({ id: "sim" + String(n).padStart(8, "0"), t: "Parecida " + n, a: "Otro " + n, i: "https://i.ytimg.com/x.jpg", from: "Artista " + (n % 8), of: ["a"], at: now })) });
  a.store.lists = JSON.stringify(Array.from({ length: 30 }, (_, n) => ({ id: "l" + n, t: "Lista " + n, songs: all })));
  a.store.opened = JSON.stringify(Array.from({ length: 12 }, (_, n) => ({ type: "album", id: "al" + n, t: "Álbum " + n, i: "https://i.ytimg.com/x.jpg" })));
  await a.press("tick"); await a.press("tick");
  for (const tv of [false, true]) { a.ctl.tv = tv; for (const tab of ["home", "search", "mine"]) { await a.press("tab", undefined, tab); await a.view(); } await a.press("page", "memory"); await a.view(); }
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
