// The person's own playlists, kept with the plugin: [{ id, t, songs }], the one touched last first.
import { listOf } from "./music.js";
import { read, write } from "./library.js";

const LISTS = 30, SONGS = 300;
export const lists = () => listOf(read("lists")).map((x) => ({ ...x, songs: listOf(x.songs) }));
export const listById = (id) => lists().find((x) => x.id === id);
const clean = ({ w, got, size, mime, from, of, at, ...song }) => song;

/** A new list, with [songs] in it. Answers it. */
export function newList(name, songs = []) {
  const x = { id: "l" + Date.now(), t: String(name).trim().slice(0, 60), songs: songs.slice(0, SONGS).map(clean) };
  write("lists", [x, ...lists()].slice(0, LISTS));
  return x;
}
/** Puts a song in a list: false when it was there already. */
export function addTo(id, song) {
  const all = lists(), x = all.find((y) => y.id === id);
  if (!x || x.songs.some((y) => y.id === song.id)) return false;
  x.songs = [...x.songs, clean(song)].slice(-SONGS);
  write("lists", [x, ...all.filter((y) => y !== x)]);
  return true;
}
export function takeFrom(id, songId) { write("lists", lists().map((x) => (x.id === id ? { ...x, songs: x.songs.filter((y) => y.id !== songId) } : x))); }
export function rename(id, name) { write("lists", lists().map((x) => (x.id === id ? { ...x, t: String(name).trim().slice(0, 60) || x.t } : x))); }
export function dropList(id) { write("lists", lists().filter((x) => x.id !== id)); }
