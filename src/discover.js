// While the person listens, this looks for songs like the ones they heard to the end, so the next Home can say «como oíste esto».
// One request a song, a song once every two weeks, and none while they jump from one to another or with no internet.
import { read, write } from "./library.js";
import { artistOf, memory, welcome } from "./memory.js";
import { related } from "./music.js";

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
