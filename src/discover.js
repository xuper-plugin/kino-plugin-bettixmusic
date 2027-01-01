// While the person listens, this looks for songs like the ones they heard to the end, so the next Home can say «como oíste esto».
// One request a song, a song once every two weeks, and none while they jump from one to another or with no internet.
import { read, write } from "./library.js";
import { artistOf, memory, plays, tally, welcome } from "./memory.js";
import { artist, listOf, related } from "./music.js";

const AGAIN_S = 14 * 86400, KEPT = 240, EACH = 12;
const kept = () => { const s = read("similar"); return { seen: s.seen || {}, list: Array.isArray(s.list) ? s.list : [] }; };

/** Looks for songs like [song]. [again]: even if it was done lately (the person asked for more like it). */
export async function explore(song, again) {
  const now = Math.floor(Date.now() / 1000), s = kept();
  if (!song || !song.id || (!again && now - (s.seen[song.id] || 0) < AGAIN_S)) return;
  let found;
  try { found = await related(song.id); } catch (e) { kino.log("similar:", e.code || "error"); return; }
  const m = memory(), { seen, list } = kept(), by = new Map(list.map((x) => [x.id, x])), mine = artistOf(song);
  let added = 0;
  for (const x of found) {
    const old = by.get(x.id);
    if (old) { if (!old.of.includes(song.t)) old.of = [...old.of, song.t].slice(-4); continue; } // several songs lead to it: a surer guess
    if (added >= EACH || x.id === song.id || m.songs[x.id] || !welcome(x, m)) continue;
    by.set(x.id, { ...x, from: mine, of: [song.t], at: now });
    added++;
  }
  const fresh = Object.fromEntries(Object.entries({ ...seen, [song.id]: now }).filter(([, at]) => now - at < AGAIN_S));
  write("similar", { seen: fresh, list: [...by.values()].sort((a, b) => b.at - a.at).slice(0, KEPT) });
}

/** What was found and not heard yet, the surest first. */
export function similar(m = memory()) {
  return kept().list.filter((x) => !m.songs[x.id] && welcome(x, m)).sort((a, b) => b.of.length - a.of.length || b.at - a.at);
}

/** «Porque oíste a X»: for the artists heard most lately, the songs found because of them. [{ artist, songs }] */
export function because(top, m = memory()) {
  const all = similar(m);
  return top.map((artist) => ({ artist, songs: all.filter((x) => x.from === artist && artistOf(x) !== artist).slice(0, 10) })).filter((x) => x.songs.length >= 4);
}

/** Songs to start from before anything was heard: those of the artists picked the first time. */
export function plant(artist, songs) {
  const s = kept(), now = Math.floor(Date.now() / 1000), have = new Set(s.list.map((x) => x.id));
  write("similar", { seen: s.seen, list: [...songs.filter((x) => !have.has(x.id)).map((x) => ({ ...x, from: artist, of: [artist], at: now })), ...s.list].slice(0, KEPT) });
}

// ---- What is near the artists the person hears most: a page of YouTube each, kept a week ----
const WEEK_S = 7 * 86400, CLOSEST = 3, PAGES = 12;
const pages = () => { const p = read("tastes"); return Array.isArray(p) ? {} : p; };
const nowS = () => Math.floor(Date.now() / 1000);

/** The artists that say most of the person: those heard most lately, then those picked the first time. [{ id, t }] */
export function closest(m = memory()) {
  const all = plays(m).slice(-80).reverse().filter((x) => x.p), names = new Map(all.map((x) => [x.p, artistOf(x)]));
  const list = [...tally(all, (x) => x.p).map(([id]) => ({ id, t: names.get(id) })), ...m.picks];
  return list.filter((x, n) => !m.less.includes(x.t) && list.findIndex((y) => y.id === x.id) === n).slice(0, CLOSEST);
}
export function keepPage(id, page, at = nowS()) {
  const { t, songs, albums, similar: like, playlists } = page;
  write("tastes", Object.fromEntries(Object.entries({ ...pages(), [id]: { at, t, songs: listOf(songs).slice(0, 10), albums: listOf(albums).slice(0, 10), similar: listOf(like), playlists: listOf(playlists) } }).sort((a, b) => b[1].at - a[1].at).slice(0, PAGES)));
}
export const pageOf = (id) => pages()[id];
/** The next of those artists whose page is still to be read, if any. */
export const unread = () => { const p = pages(); return closest().find((x) => !p[x.id] || nowS() - p[x.id].at > WEEK_S); };
export async function readNext() {
  const x = unread();
  if (!x) return false;
  try { keepPage(x.id, await artist(x.id)); } catch (e) { kino.log("artist page:", e.code || "error"); keepPage(x.id, pageOf(x.id) || { t: x.t }, nowS() - WEEK_S + 3600); } // again in an hour
  return true;
}
// One of each by turns, so the first artist does not fill the row.
const byTurns = (lists, max) => { const out = new Map(); for (let n = 0; n < 12; n++) for (const l of lists) if (l[n] && !out.has(l[n].id)) out.set(l[n].id, l[n]); return [...out.values()].slice(0, max); };
/** The Home's rows for this person, or null while nothing is known: { best: { id, t, songs } or null, artists, albums, playlists }. */
export function taste(m = memory()) {
  const p = pages(), near = closest(m).filter((x) => p[x.id]).map((x) => ({ ...p[x.id], id: x.id, t: p[x.id].t || x.t })), of = (key) => near.map((x) => listOf(x[key]));
  if (!near.length) return null;
  const top = near.map((x) => ({ id: x.id, t: x.t, songs: x.songs.filter((y) => welcome(y, m)) })).find((x) => x.songs.length >= 3);
  return { best: top || null, artists: byTurns(of("similar"), 12).filter((x) => !near.some((y) => y.id === x.id) && !m.less.includes(x.t)), albums: byTurns(near.map((x) => listOf(x.albums).map((y) => ({ ...y, a: [x.t, y.a].filter(Boolean).join(" · ") }))), 12), playlists: byTurns(of("playlists"), 12) };
}
