// What the person keeps (kino.storage) and the list being listened to.
import { listOf } from "./music.js";
import { tw } from "./words.js";

export const read = (key) => { try { return JSON.parse(kino.storage.get(key) || "[]"); } catch (e) { return []; } };
export const write = (key, v) => { try { kino.storage.set(key, JSON.stringify(v)); } catch (e) { kino.log("not kept:", key, (e && e.message) || ""); } };
export const favs = () => listOf(read("favs")), favArtists = () => listOf(read("favArtists")), recents = () => listOf(read("recents")), opened = () => listOf(read("opened"));
/** [x] at the head of a list, with when: the last thing done comes first. */
export const putFirst = (key, x, max) => write(key, [{ ...x, at: Date.now() }, ...listOf(read(key)).filter((y) => y.id !== x.id)].slice(0, max));
export function toggle(key, x, max) {
  const list = listOf(read(key)), had = list.some((y) => y.id === x.id);
  write(key, had ? list.filter((y) => y.id !== x.id) : [x, ...list].slice(0, max));
  return !had;
}

// The listening session: the list play was pressed on. upNext hands over what follows.
export const session = () => { const s = read("session"); return { songs: listOf(s.songs), sent: s.sent === true }; };
export function startPlay(songs) {
  const first = songs[0];
  if (!first) return { toast: tw("No hay canciones para escuchar.", "No songs to play.") };
  write("session", { songs: songs.slice(0, 100), sent: false });
  putFirst("recents", first, 40);
  return { go: { play: { ref: "song:" + first.id, kind: "music", id: first.id, title: first.t } } };
}
export const known = (id) => [...session().songs, ...recents(), ...favs()].find((x) => x.id === id);
export function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
