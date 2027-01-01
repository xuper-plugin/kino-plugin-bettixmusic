// The music in the shape the screens draw: a song is { id, t, a, i, d } (its YouTube id, title, artist, picture, seconds).
import { findAll, itemsOf, mainList, only, radioOf, txt, yt } from "./youtube.js";

export const MAX_ROWS = 50; // Kino takes 600 nodes a screen and each row uses 9
const HOME_MS = 6 * 3600 * 1000;

export const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
export const str = (v) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
export const link = (v) => (/^https?:\/\//.test(str(v)) ? str(v) : "");
const thumb = (u, size) => link(u).replace(/=w\d+-h\d+/, "=w" + size + "-h" + size);
const VALID_ID = /^[A-Za-z0-9_-]{11}$/;

function songOf(x) {
  if (!x || !VALID_ID.test(str(x.id))) return null;
  return { id: x.id, t: str(x.t).slice(0, 200) || x.id, a: str(x.a).slice(0, 200), i: thumb(x.i, 300) || "https://i.ytimg.com/vi/" + x.id + "/hqdefault.jpg", ...(x.d > 0 ? { d: x.d } : {}), ...(x.m && x.m !== x.a ? { m: str(x.m).slice(0, 80) } : {}), ...(x.p ? { p: x.p } : {}) };
}
export const songsOf = (v) => [...new Map(listOf(v).map(songOf).filter(Boolean).map((x) => [x.id, x])).values()];
const cardsOf = (v, max) => v.slice(0, max).map(({ id, t, a, i }) => ({ id, t, ...(a ? { a } : {}), i: thumb(i, 300) }));
const songsIn = (root) => songsOf(only(root, "song"));

export function itemOf(x) {
  return { id: x.id, ref: "song:" + x.id, title: x.t, kind: "music", ids: { youtube: x.id }, ...(x.a ? { artist: x.a } : {}), ...(x.i ? { poster: x.i } : {}), ...(x.d ? { runtimeMinutes: Math.max(1, Math.round(x.d / 60)) } : {}) };
}
export const trackOf = (x) => ({ ref: "song:" + x.id, title: x.t, artist: x.a, ids: { youtube: x.id }, ...(x.i ? { still: x.i } : {}), ...(x.d ? { runtimeMinutes: Math.max(1, Math.round(x.d / 60)) } : {}) });

// ---- The Home: the country's charts and the genres, kept for hours so opening the plugin asks nothing again ----

// The genres most listened to come first: their songs fill the Home's rows.
const FIRST = [/urban/i, /pop latin|latin/i, /mexic/i, /rock en esp/i, /vallenato/i, /^pop$/i, /hip-?hop/i, /^rock$/i];
const rank = (t) => { const n = FIRST.findIndex((re) => re.test(t)); return n < 0 ? FIRST.length : n; };

async function genresOf() {
  const grids = findAll(await yt("browse", { browseId: "FEmusic_moods_and_genres" }), "gridRenderer");
  // The page lists the moods and then the genres; here the genres go first. A genre's id is the `params` its page is asked with.
  const all = grids.map((g, n) => [g, n === 0 && grids.length > 1]).reverse().flatMap(([g, mood]) => findAll(g, "musicNavigationButtonRenderer").map((b) => ({ id: str(b.clickCommand?.browseEndpoint?.params), t: txt(b.buttonText), ...(mood ? { mood } : {}) })).sort((a, b) => rank(a.t) - rank(b.t)));
  return all.filter((g) => g.t && /^[A-Za-z0-9%_=-]{1,200}$/.test(g.id));
}

async function charts() {
  const data = await yt("browse", { browseId: "FEmusic_charts" });
  const lists = only(data, "playlist"), list = lists.find((x) => !/\d/.test(x.t)) || lists[0];
  const songs = list ? songsIn(mainList(await yt("browse", { browseId: list.id }))).slice(0, MAX_ROWS) : [];
  return { songs, artists: cardsOf(only(data, "artist"), 40), lists: cardsOf(lists, 6), hero: { t: "Top " + songs.length, s: list ? list.t : "", i: songs[0] ? songs[0].i : "" } };
}

const SHAPE = 3; // of what is kept: another one is asked again
const kept = () => { try { const k = JSON.parse(kino.storage.get("home") || "null"); return k && k.home && k.v === SHAPE && k.lang === kino.lang ? k : null; } catch (e) { return null; } };

/** What is kept of the Home, whatever its age: { songs, artists, genres, lists, hero, news?, genre? }, or null. */
export const homeNow = () => { const k = kept(); return k ? { ...k.home, ...k.more } : null; };

/** The Home, from what is kept while it is fresh. A failure leaves the old one: a Home of yesterday beats an error. */
export async function homeData(force) {
  const old = kept();
  if (old && !force && Date.now() - old.at < HOME_MS) return old.home;
  try {
    const [top, genres] = await Promise.all([charts(), genresOf()]);
    if (!top.songs.length && !genres.length) throw kino.error("unavailable", "empty home");
    const home = { ...top, genres };
    kino.storage.set("home", JSON.stringify({ v: SHAPE, at: Date.now(), lang: kino.lang, home, more: {} }));
    return home;
  } catch (e) {
    if (!old) throw e;
    kino.log("home: kept one used,", e.code || "error");
    return old.home;
  }
}

/** A genre: its songs and its playlists (a mood often has playlists only). */
export async function genre(id) {
  const data = await yt("browse", { browseId: "FEmusic_moods_and_genres_category", params: id });
  return { songs: songsIn(data).slice(0, MAX_ROWS), playlists: cardsOf(only(data, "playlist"), 20) };
}

// New albums: YouTube's page comes flooded by a few unknown names, so one an artist, those [known] first.
async function newAlbums(known) {
  const all = only(await yt("browse", { browseId: "FEmusic_new_releases_albums" }), "album"), by = new Map(), times = new Map(), nameOf = (x) => x.a.split(" · ")[0];
  for (const x of all) { const who = nameOf(x); times.set(who, (times.get(who) || 0) + 1); if (who && !by.has(who)) by.set(who, x); }
  const own = new Set(known.map((x) => x.toLowerCase())), rank2 = ([who]) => (own.has(who.toLowerCase()) ? 0 : times.get(who) > 3 ? 2 : 1);
  return cardsOf([...by.entries()].sort((a, b) => rank2(a) - rank2(b)).map((x) => x[1]), 10);
}

/** The next part of the Home still to be brought, one a call, kept with it: false when nothing is left. [known]: artists of the person. */
export const partLeft = () => { const k = kept(); return k ? ["news", "genre"].find((x) => !(k.more || {})[x]) || "" : ""; };
export async function bringPart(known) {
  const part = partLeft(), k = kept();
  if (!part) return false;
  let found = part === "news" ? [] : { songs: [], playlists: [] };
  try {
    const first = k.home.genres.find((g) => !g.mood);
    if (part === "news") found = await newAlbums([...known, ...k.home.artists.map((x) => x.t)]);
    else if (first) { const g = await genre(first.id); found = { id: first.id, t: first.t, songs: g.songs.slice(0, 10), playlists: g.playlists.slice(0, 10) }; }
  } catch (e) { kino.log("home part:", part, e.code || "error"); } // kept empty: asked again with the next Home
  kino.storage.set("home", JSON.stringify({ ...k, more: { ...k.more, [part]: found } }));
  return true;
}

// ---- Search, pages and what comes next ----
const SEARCH = {
  songs: ["song", "EgWKAQIIAWoMEA4QChADEAQQCRAF"],
  artists: ["artist", "EgWKAQIgAWoMEA4QChADEAQQCRAF"],
  albums: ["album", "EgWKAQIYAWoMEA4QChADEAQQCRAF"],
  playlists: ["playlist", "EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D"],
};
export async function searchIn(kind, q) {
  const [type, params] = SEARCH[kind], found = only(await yt("search", { query: q, params }), type);
  return kind === "songs" ? songsOf(found) : cardsOf(found, 20);
}
export const suggestions = async (q) => findAll(await yt("music/get_search_suggestions", { input: q }), "searchSuggestionRenderer").map((s) => txt(s.suggestion)).filter(Boolean).slice(0, 7);

const headOf = (data) => findAll(data, "musicResponsiveHeaderRenderer")[0] || findAll(data, "musicImmersiveHeaderRenderer")[0] || findAll(data, "musicVisualHeaderRenderer")[0] || {};
const imageOf = (head) => { const all = findAll(head.thumbnail, "thumbnails")[0] || []; return all.length ? thumb(all[all.length - 1].url, 300) : ""; };

export async function playlist(id) {
  const data = await yt("browse", { browseId: id }), head = headOf(data), songs = songsIn(mainList(data)).slice(0, MAX_ROWS);
  return { t: txt(head.title), i: imageOf(head) || (songs[0] ? songs[0].i : ""), songs };
}
export async function album(id) {
  const data = await yt("browse", { browseId: id }), head = headOf(data), i = imageOf(head), by = txt(head.straplineTextOne);
  const year = (/\b(19|20)\d{2}\b/.exec(txt(head.subtitle)) || [""])[0];
  return { t: txt(head.title), a: [by, year].filter(Boolean).join(" · "), i, songs: songsOf(only(mainList(data), "song").map((x) => ({ ...x, a: x.a || by, i: x.i || i }))).slice(0, MAX_ROWS) };
}
/** An artist. [more]: the playlist with all their songs, for «Ver todas». */
export async function artist(id) {
  const data = await yt("browse", { browseId: id }), head = headOf(data), all = itemsOf(data), list = mainList(data);
  return { t: txt(head.title), i: imageOf(head), songs: list === data ? [] : songsIn(list), albums: cardsOf(all.filter((x) => x.type === "album"), 15),
    similar: cardsOf(all.filter((x) => x.type === "artist" && x.id !== id), 12), playlists: cardsOf(all.filter((x) => x.type === "playlist"), 10), more: str(list.bottomEndpoint?.browseEndpoint?.browseId) };
}

export const related = async (id) => songsOf(radioOf(await yt("next", { videoId: id, playlistId: "RDAMVM" + id, isAudioOnly: true })));

export async function lyricsOf(id) {
  const page = findAll(await yt("next", { videoId: id }), "browseId").find((x) => /^MPLY/.test(x));
  if (!page) return null;
  const shelf = findAll(await yt("browse", { browseId: page }), "musicDescriptionShelfRenderer")[0], plain = txt(shelf && shelf.description);
  return plain ? { plain: plain.slice(0, 20000), label: "YouTube Music" } : null;
}
