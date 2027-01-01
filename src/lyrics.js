// The words of a song: LRCLIB's, which say when each line is sung (an open database, free and with no key), or else YouTube Music's text.
// The reading of LRCLIB comes from kino-plugin-lyrics-lrclib (kinotvapp, Apache-2.0).
import { lyricsOf, str } from "./music.js";

const plain = (v) => str(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// A video's title says more than the song's: «Tormentos (Video Oficial)».
const titleOf = (t) => str(t).replace(/\s*[([][^)\]]*(official|oficial|video|audio|lyric|letra|visuali[sz]er|feat|ft\.|remaster)[^)\]]*[)\]]/gi, "").trim() || str(t);

const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
/** LRC text as Kino's lines, [{ ms, text }], in order. A line may carry several times. */
export function linesOf(lrc) {
  const out = [], shift = Number((/^\[offset:\s*([+-]?\d+)/im.exec(str(lrc)) || [])[1]) || 0;
  for (const raw of str(lrc).split(/\r?\n/)) {
    const stamps = [...raw.trim().matchAll(STAMP)], text = raw.replace(STAMP, "").trim();
    if (stamps.length && stamps[0].index === 0 && text) for (const s of stamps) out.push({ ms: Math.max(0, Number(s[1]) * 60000 + Number(s[2]) * 1000 + (s[3] ? Number(s[3].padEnd(3, "0")) : 0) - shift), text });
  }
  return out.sort((a, b) => a.ms - b.ms);
}

// The entry that is this song: same title and artist, the one that lasts the same, with times before one without.
async function fromLrclib(x) {
  const title = titleOf(x.t), who = x.m || x.a, q = (o) => Object.entries(o).map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
  const r = await kino.fetch("https://lrclib.net/api/search?" + q({ track_name: title, artist_name: who }), { timeoutMs: 5000 });
  if (!r.ok) return null;
  const t = plain(title), a = plain(who), list = r.json();
  const same = (Array.isArray(list) ? list : []).filter((e) => e && (plain(e.trackName) === t || plain(e.trackName).startsWith(t + " ") || t.startsWith(plain(e.trackName) + " ")) && (!a || plain(e.artistName).includes(a) || a.includes(plain(e.artistName))));
  const gap = (e) => (x.d ? Math.abs((Number(e.duration) || 0) - x.d) : 0), timed = (e) => (str(e.syncedLyrics) && gap(e) <= 3 ? 1 : 0);
  const e = same.sort((p, s) => timed(s) - timed(p) || gap(p) - gap(s))[0];
  if (!e) return null;
  const synced = timed(e) ? linesOf(e.syncedLyrics) : [], text = str(e.plainLyrics);
  return synced.length || text ? { ...(synced.length ? { synced, matchDurationMs: Math.round(e.duration * 1000) } : {}), ...(text ? { plain: text.slice(0, 20000) } : {}), label: "LRCLIB" } : null;
}

/** The lyrics of a song of ours { id, t, a, d, m }, or null: those that follow the song first, then any text. */
export async function wordsOf(x) {
  const timed = await fromLrclib(x).catch((e) => { kino.log("lrclib:", e.code || "error"); return null; });
  if (timed && timed.synced) return timed;
  return (await lyricsOf(x.id).catch((e) => { if (timed) return null; throw e; })) || timed;
}
