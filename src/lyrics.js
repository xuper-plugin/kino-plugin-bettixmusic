// The words of a song, the best there is: lrc.red's, which say when each word is sung; else LRCLIB's, when each line is; else YouTube Music's
// text. None needs a key. How LRCLIB is read comes from kino-plugin-lyrics-lrclib (kinotvapp, Apache-2.0), and lrc.red from JuanLyrics
// (kino-plugin-betterlyrics, JuanDEVYT, MIT).
import { lyricsOf, str } from "./music.js";

const plain = (v) => str(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// A video's title says more than the song's: «Tormentos (Video Oficial)».
const titleOf = (t) => str(t).replace(/\s*[([][^)\]]*(official|oficial|video|audio|lyric|letra|visuali[sz]er|feat|ft\.|remaster|\bcon |\bwith )[^)\]]*[)\]]/gi, "").trim() || str(t);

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

const unescaped = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[n]);
const clockMs = (v) => { const p = str(v).replace(/s$/, "").split(":").map(Number); return p.length && p.every(Number.isFinite) && str(v) ? Math.round(p.reduce((sum, n) => sum * 60 + n, 0) * 1000) : null; };
const attr = (tag, name) => (new RegExp("\\b" + name + '="([^"]*)"').exec(tag) || [])[1];
/** TTML as Kino's lines, each with its words when they are timed: [{ ms, endMs, text, words: [{ ms, endMs, text }] }]. */
export function wordsOfTtml(xml) {
  const out = [];
  for (const [, tag, inside] of str(xml).matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    // The voices behind are sung over the line: left out, or the words would go back in time.
    const body = inside.replace(/<span\b[^>]*role="x-bg"[^>]*>(?:\s*<span\b[^>]*>[^<]*<\/span>\s*)*[^<]*<\/span>/g, "");
    const words = [...body.matchAll(/<span\b([^>]*)>([^<]*)<\/span>(\s*)/g)].map(([, t, text, space]) => ({ ms: clockMs(attr(t, "begin")), endMs: clockMs(attr(t, "end")), text: unescaped(text) + (space ? " " : "") })).filter((w) => w.ms !== null && w.text.trim());
    const text = (words.length ? words.map((w) => w.text).join("") : unescaped(body.replace(/<[^>]*>/g, ""))).replace(/\s+/g, " ").trim(), ms = clockMs(attr(tag, "begin")) ?? (words[0] && words[0].ms), endMs = clockMs(attr(tag, "end"));
    if (text && Number.isFinite(ms)) out.push({ ms, ...(endMs > ms ? { endMs } : {}), text, ...(words.length ? { words: words.map((w) => ({ ms: w.ms, ...(w.endMs > w.ms ? { endMs: w.endMs } : {}), text: w.text })) } : {}) });
  }
  return out.sort((a, b) => a.ms - b.ms);
}

// lrc.red: a search, then the file of the same recording (the same length, give or take 3 s: the times are of no use for another cut).
async function fromLrcRed(x) {
  const title = titleOf(x.t), t = plain(title), opts = { headers: { Accept: "application/json" }, timeoutMs: 4000 };
  // Any of its artists will do: some are written there in another alphabet.
  const artists = [x.m, ...str(x.a).split(/, | y | & | and | feat\.? /)].map(plain).filter(Boolean);
  const find = async (words) => {
    const r = await kino.fetch("https://lrc.red/search.json?q=" + encodeURIComponent(words), opts);
    return ((r.ok && r.json()) || { hits: [] }).hits.find((h) => h && /^[A-Za-z0-9]{6,20}$/.test(str(h.isrc)) && plain(h.title) === t && artists.some((a) => plain(h.artist).includes(a)) && x.d && Math.abs(Number(h.duration) - x.d) <= 3);
  };
  const hit = (await find(title + " " + (x.m || x.a))) || (await find(title));
  if (!hit) return null;
  const f = await kino.fetch("https://lrc.red/s/" + hit.isrc + ".ttml", opts), synced = f.ok ? wordsOfTtml(f.text()) : [];
  return synced.some((l) => l.words) ? { synced, matchDurationMs: Math.round(hit.duration * 1000), label: "lrc.red" } : null;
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
  const byWord = await fromLrcRed(x).catch((e) => { kino.log("lrc.red:", e.code || "error"); return null; });
  if (byWord) return byWord;
  const timed = await fromLrclib(x).catch((e) => { kino.log("lrclib:", e.code || "error"); return null; });
  if (timed && timed.synced) return timed;
  return (await lyricsOf(x.id).catch((e) => { if (timed) return null; throw e; })) || timed;
}
