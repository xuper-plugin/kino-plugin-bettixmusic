// What the person keeps (kino.storage) and the list being listened to.
import { listOf } from "./music.js";
import { tw } from "./widgets.js";

export const read = (key) => { try { return JSON.parse(kino.storage.get(key) || "[]"); } catch (e) { return []; } };
export const write = (key, v) => { try { kino.storage.set(key, JSON.stringify(v)); } catch (e) { kino.log("no se guardó", key, (e && e.message) || ""); } };
export const favs = () => listOf(read("favs")), favArtists = () => listOf(read("favArtists")), recents = () => listOf(read("recents")), recentCats = () => listOf(read("cats"));
export const putFirst = (key, x, max) => write(key, [x, ...listOf(read(key)).filter((y) => y.id !== x.id)].slice(0, max));
export function toggle(key, x, max) {
  const list = listOf(read(key)), had = list.some((y) => y.id === x.id);
  write(key, had ? list.filter((y) => y.id !== x.id) : [x, ...list].slice(0, max));
  return !had;
}

// La sesión de escucha: la lista desde la que se tocó play. upNext entrega lo que sigue.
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
