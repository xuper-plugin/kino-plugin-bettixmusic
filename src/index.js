// BettixMusic: what Kino calls. The music comes from YouTube Music as a guest: no account, no keys.
import { fromBrowser, streamOf } from "./audio.js";
import { listening, readSaved, saveAhead, savedSongs, savedStream } from "./offline.js";
import { known, putFirst, recents, session, write } from "./library.js";
import { genre, homeData, itemOf, link, listOf, lyricsOf, related, searchIn, str, trackOf } from "./music.js";

export { screen } from "./screen.js";
export { screenEvent } from "./events.js";
export { readSaved as read };

export async function home() {
  const items = (await homeData()).songs.map(itemOf);
  return items.length ? [{ id: "trending", title: "BettixMusic — Tendencias", items }] : [];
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
  const id = songId(ref);
  return { episodes: [{ season: 1, number: 1, ...trackOf(known(id) || { id, t: "Canción", a: "", i: "" }) }] };
}

export async function resolve(ref, options) {
  const web = /^web:([A-Za-z0-9_-]{11})$/.exec(String(ref)); // the copy Kino tries when the others do not play
  if (web) return fromBrowser(web[1]);
  const id = songId(ref), saved = savedStream(id);
  try { return await streamOf(id, !!(options && options.retry), !!saved); } catch (e) { if (saved) return saved; throw e; }
}

// Al acabarse la cola: primero el resto de la lista que la persona abrió; después, canciones relacionadas.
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
  const t = event && event.type === "trackChanged" && event.track;
  const id = t && /^song:(.+)$/.exec(String(t.ref));
  if (id && listening()) saveAhead(id[1]);
  if (id) putFirst("recents", known(id[1]) || { id: id[1], t: str(t.title), a: str(t.artist), i: link(t.still) }, 40);
  return null;
}

const plain = (v) => str(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export async function lyrics(query) {
  const q = query || {}, yt = str(q.ids && q.ids.youtube);
  // Una canción abierta desde la pantalla puede llegar sin id: se reconoce por título entre lo que este plugin puso a sonar.
  const mine = [...session().songs, ...recents()].find((x) => (yt ? x.id === yt : plain(x.t) === plain(q.title) && (!q.artist || plain(x.a) === plain(q.artist))));
  const id = yt || (mine && mine.id);
  return id ? lyricsOf(id) : null;
}
