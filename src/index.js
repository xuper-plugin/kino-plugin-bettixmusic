// Music: what Kino calls. The music comes from YouTube Music as a guest: no account, no keys.
import { fromBrowser, streamOf } from "./audio.js";
import { explore } from "./discover.js";
import { artistOf, memory, remember, starts } from "./memory.js";
import { wordsOf } from "./lyrics.js";
import { readSaved, savedWords, saveAhead, savedSongs, savedStream } from "./offline.js";
import { favs, known, putFirst, recents, session, toggle, write } from "./library.js";
import { genre, homeData, itemOf, link, listOf, related, searchIn, str, trackOf } from "./music.js";

export { screen } from "./screen.js";
export { screenEvent } from "./events.js";
export { readSaved as read };

export async function home() {
  const items = (await homeData()).songs.map(itemOf);
  return items.length ? [{ id: "trending", title: "Music: lo más escuchado", items }] : [];
}

export async function search(query) {
  const q = str(query && query.q);
  return q ? (await searchIn("songs", q)).map(itemOf) : [];
}

export async function categories() {
  return (await homeData()).genres.slice(0, 24).map((g) => ({ id: "g" + kino.crypto.hash("md5", g.id).slice(0, 12), title: g.t.slice(0, 40), ref: "cat:" + g.id }));
}

export async function browse(ref) {
  return { items: (await genre(String(ref).replace(/^cat:/, ""))).songs.map(itemOf) };
}

function songId(ref) {
  const m = /^song:([A-Za-z0-9_-]{11})$/.exec(String(ref));
  if (!m) throw kino.error("not_found", "ref no es una canción: " + String(ref).slice(0, 60));
  return m[1];
}

export async function episodes(ref) {
  const id = songId(ref), x = known(id) || { id, t: "Canción", a: "", i: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" };
  return { series: { title: x.t, poster: x.i, backdrop: x.i, overview: x.a || undefined }, episodes: [{ season: 1, number: 1, ...trackOf(x) }] };
}

export async function resolve(ref, options) {
  const web = /^web:([A-Za-z0-9_-]{11})$/.exec(String(ref)); // the copy Kino tries when the others do not play
  if (web) return fromBrowser(web[1]);
  const id = songId(ref), saved = savedStream(id);
  try { return await streamOf(id, !!(options && options.retry), !!saved); } catch (e) { if (saved) return saved; throw e; }
}

// At the end of the queue: first the rest of the list the person opened, then songs like them.
export async function upNext({ current, queue } = {}) {
  const s = session(), heard = new Set([...s.songs.map((x) => x.id), ...listOf(queue && queue.history).map((x) => String(x.ref).slice(5))]);
  try {
    const id = songId(current && current.ref), at = s.songs.findIndex((x) => x.id === id);
    if (at >= 0 && !s.sent && at + 1 < s.songs.length) {
      write("session", { songs: s.songs, sent: true });
      return { tracks: s.songs.slice(at + 1, at + 51).map(trackOf) };
    }
    heard.add(id);
    const next = (await related(id)).filter((x) => !heard.has(x.id)).slice(0, 25);
    write("session", { songs: [...s.songs, ...next].slice(-100), sent: true });
    saveAhead(id);
    return { tracks: next.map(trackOf) };
  } catch (e) {
    kino.log("upNext:", (e && e.message) || "");
    return { tracks: savedSongs().filter((x) => !heard.has(x.id)).map(trackOf) }; // no internet: the saved ones go on
  }
}

export async function playerEvent(event) {
  const t = event && event.type === "trackChanged" && event.track, found = t && /^song:([A-Za-z0-9_-]{11})$/.exec(String(t.ref));
  if (!found) return null;
  const song = known(found[1]) || { id: found[1], t: str(t.title), a: str(t.artist), i: link(t.still) };
  const before = starts(song);
  putFirst("recents", song, 40);
  // Nobody waits for this: Kino takes the answer now and lets it go on for some seconds. A jump from song to song starts nothing.
  if (before) saveAhead(song.id).then(() => explore(before));
  return null;
}

// In the player: «Me gusta» keeps the song and looks for more like it; «No más» leaves it at once and never offers it again.
const playingNow = () => { const m = memory(), last = m.log[m.log.length - 1]; return last && m.songs[last[0]] ? { ...m.songs[last[0]], id: last[0] } : null; };
// On a phone Kino gives them less than half the width: two words fit, their icons do not.
export async function playerSlot(ctx) {
  const en = /^en/i.test(String(kino.lang || "")), tv = !!ctx && ctx.surface === "tv", x = playingNow(), liked = !!x && favs().some((y) => y.id === x.id);
  return { refreshMs: 3000, items: [{ id: "more", ...(tv ? { icon: liked ? "check" : "heart" } : {}), label: liked ? (en ? "Saved" : "Guardada") : en ? "Like" : "Me gusta" }, { id: "less", ...(tv ? { icon: "close" } : {}), label: en ? "No more" : "No más" }] };
}
export async function playerSlotAction(event) {
  const x = playingNow();
  if (!x) return null;
  if (event.id === "more") {
    if (toggle("favs", x, 200)) { remember((m) => { m.less = m.less.filter((y) => y !== x.id && y !== artistOf(x)); }); explore(x, true); }
    return null;
  }
  remember((m) => { m.less = [...new Set([...m.less, x.id])].slice(-80); });
  try { const next = ((await kino.player.queue.list()).upcoming || [])[0]; if (next) await kino.player.queue.playAt(next.queueId); } catch (e) { kino.log("next:", e.code || "error"); }
  return null;
}

const plain = (v) => str(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export async function lyrics(query) {
  const q = query || {}, yt = str(q.ids && q.ids.youtube);
  // A song opened from the screen may come with no id: it is told by its title among what this plugin played.
  const mine = [...session().songs, ...recents()].find((x) => (yt ? x.id === yt : plain(x.t) === plain(q.title) && (!q.artist || plain(x.a) === plain(q.artist))));
  const id = yt || (mine && mine.id);
  if (!id) return null;
  const length = Math.round(Number(q.durationMs) / 1000), x = mine || known(id) || { id, t: str(q.title), a: str(q.artist) };
  return savedWords(id) || wordsOf({ ...x, id, ...(length > 0 ? { d: length } : {}) });
}
