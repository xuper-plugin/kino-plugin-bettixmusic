// The next songs, kept on the device to be heard without internet. While a song plays, the ones that follow it are saved little by
// little in a lighter sound; with internet the best one is still what plays. Kino gives a plugin 16 MB: about seven songs.
import { songCopy } from "./audio.js";
import { read, session, write } from "./library.js";
import { wordsOf } from "./lyrics.js";

const PART = 524288; // one of the sizes Kino reads a plugin's stream in, so a read is one stored part as it is
const ROOM = 11500000; // of the 16 MB, a third goes in the base64 and a little is left for the favourites
const AHEAD = 3, PER_CALL = 2, WORK_MS = 11000;

const keyOf = (id, n) => "a:" + id + ":" + n;
const list = () => read("saved").filter((x) => x && x.id && x.size > 0);
/** The songs that are whole on the device, newest first. */
export const savedSongs = () => list().filter((x) => x.got >= x.size);

/** The lyrics kept with a saved song, or null. */
export function savedWords(id) { try { return JSON.parse(kino.storage.get("ly:" + id) || "null"); } catch (e) { return null; } }

function drop(x) { kino.storage.remove("ly:" + x.id); for (let n = 0; n * PART < x.size; n++) kino.storage.remove(keyOf(x.id, n)); }
export function clearSaved() { list().forEach(drop); write("saved", []); }

/** The stream of a saved song, or null. */
export function savedStream(id) {
  const x = savedSongs().find((y) => y.id === id);
  return x ? { source: "plugin", handle: "saved:" + id, size: x.size, mime: x.mime, label: "Sin conexión", reading: { chunkBytes: PART, ahead: 1, keep: 3 }, ...(x.d ? { durationMs: x.d * 1000 } : {}) } : null;
}

/** Kino's player asks for a piece of a saved song. */
export async function readSaved({ handle, offset, length }) {
  const id = String(handle).replace(/^saved:/, ""), x = list().find((y) => y.id === id), end = Math.min(offset + length, x ? x.size : 0);
  const part = (n) => { const b = kino.storage.get(keyOf(id, n)); if (!b) throw kino.error("not_found", "saved song gone"); return b; };
  if (end <= offset) throw kino.error("not_found", "saved song gone");
  const first = Math.floor(offset / PART), last = Math.floor((end - 1) / PART);
  if (offset % PART === 0 && (end === x.size || end % PART === 0) && first === last) return { bytes: part(first) };
  let hex = "";
  for (let n = first; n <= last; n++) hex += kino.crypto.convert(part(n), "base64", "hex");
  return { bytes: kino.crypto.convert(hex.slice((offset - first * PART) * 2, (end - first * PART) * 2), "hex", "base64") };
}

async function save(song, until) {
  const copy = await songCopy(song.id);
  if (!copy || copy.size > ROOM / 3) return false; // an hour-long mix would take everybody's place
  let all = list(), x = all.find((y) => y.id === song.id && y.size === copy.size);
  if (!x) {
    all.filter((y) => y.id === song.id).forEach(drop);
    x = { ...song, size: copy.size, mime: copy.mime, got: 0 };
    all = [x, ...all.filter((y) => y.id !== song.id)];
    while (all.reduce((sum, y) => sum + y.size, 0) > ROOM) drop(all.pop());
    write("saved", all);
  }
  while (x.got < x.size) {
    const left = until - Date.now(), end = Math.min(x.got + PART, x.size);
    if (left < 2500) return false; // the rest, with the next song
    const r = await kino.fetch(copy.url, { headers: { "User-Agent": copy.ua, Range: `bytes=${x.got}-${end - 1}` }, cookies: false, timeoutMs: left });
    if (r.status !== 206) throw kino.error("unavailable", "save " + r.status);
    kino.storage.set(keyOf(x.id, x.got / PART), r.base64());
    // Read again: the person may have cleared them meanwhile.
    const now = list(), mine = now.find((y) => y.id === x.id);
    if (!mine) { drop(x); return false; }
    x.got = mine.got = end;
    write("saved", now);
  }
  const words = until - Date.now() > 2500 && !savedWords(x.id) ? await wordsOf(song).catch(() => null) : null;
  if (words) kino.storage.set("ly:" + x.id, JSON.stringify(words));
  return true;
}

let busy = false;
/** Saves what follows [id]. Nobody waits for it: Kino takes the answer of the call at once and lets this go on for some seconds. */
export async function saveAhead(id) {
  // Kino 1.2.0 on: an older one would wait for it, and reads a plugin's stream in other sizes.
  if (busy || typeof kino.pluginVersion !== "string") return;
  busy = true;
  try {
    const until = Date.now() + WORK_MS, have = new Set(savedSongs().map((x) => x.id)), songs = session().songs, at = songs.findIndex((x) => x.id === id);
    const next = at < 0 ? [] : songs.slice(at + 1, at + 1 + AHEAD).filter((x) => !have.has(x.id)).slice(0, PER_CALL);
    for (const song of next) if (!(await save(song, until))) break;
  } catch (e) {
    kino.log("offline:", e.code || "error");
  } finally {
    busy = false;
  }
}
