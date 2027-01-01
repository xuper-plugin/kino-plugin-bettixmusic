// What the plugin knows of the person, on the device: what was heard and when, what they asked for. No account.
import { read, write } from "./library.js";

const LOG = 400, SONGS = 300, DAY = 86400;
const SKIPPED = 0, HEARD = 1, PLAYING = 2;
const nowS = () => Math.floor(Date.now() / 1000);

/** { log: [[song id, second, SKIPPED | HEARD | PLAYING]], songs: { id: song }, less: [artist or song id], more: [artist], rules, picks, made }. */
export function memory() {
  const m = read("memory"), list = (v) => (Array.isArray(v) ? v : []);
  return { log: list(m.log), songs: m.songs || {}, less: list(m.less), more: list(m.more), rules: list(m.rules), picks: list(m.picks), made: list(m.made), at: Number(m.at) || 0 };
}
export function remember(change) {
  const m = memory();
  change(m);
  m.at = Date.now();
  write("memory", m);
  return m;
}

/** The artist a song is filed under: the first one YouTube links. */
export const artistOf = (x) => x.m || x.a || "";

/**
 * A song starts. The one before it was heard if it lasted 30 s (or half of it), skipped otherwise: that one is the answer when it was
 * heard, and null when the person is jumping.
 */
export function starts(song) {
  let before = null;
  remember((m) => {
    const last = m.log[m.log.length - 1], now = nowS();
    if (last && last[2] === PLAYING) {
      const x = m.songs[last[0]] || {};
      last[2] = now - last[1] >= Math.min(30, (x.d || 60) / 2) ? HEARD : SKIPPED;
      if (last[2] === HEARD) before = { ...x, id: last[0] };
    }
    m.log = [...m.log, [song.id, now, PLAYING]].slice(-LOG);
    const { id, got, size, mime, ...facts } = song;
    m.songs[id] = facts;
    const used = new Set(m.log.map((x) => x[0]));
    for (const k of Object.keys(m.songs).slice(0, Math.max(0, Object.keys(m.songs).length - SONGS))) if (!used.has(k)) delete m.songs[k];
  });
  return before;
}

/** The part of the day of a second: 0 the morning, 1 the afternoon, 2 the night. */
export const partOf = (s) => { const h = new Date(s * 1000).getHours(); return h >= 5 && h < 12 ? 0 : h >= 12 && h < 19 ? 1 : 2; };

/** What was heard, oldest first: [{ ...song, id, at }]. */
export const plays = (m = memory()) => m.log.filter((x) => x[2] !== SKIPPED && m.songs[x[0]]).map((x) => ({ ...m.songs[x[0]], id: x[0], at: x[1] }));

/** [[name, times], ...], the most first. */
export function tally(list, key = artistOf) {
  const n = new Map();
  for (const x of list) { const k = key(x); if (k) n.set(k, (n.get(k) || 0) + 1); }
  return [...n.entries()].sort((a, b) => b[1] - a[1]);
}

/** Whether a song may be offered: not one they asked less of, nor one a rule of theirs leaves out. */
export function welcome(x, m = memory()) {
  if (m.less.includes(x.id) || m.less.includes(artistOf(x))) return false;
  const text = (x.t + " " + x.a).toLowerCase();
  return !m.rules.some((r) => (r.words || []).some((w) => text.includes(w)) || (r.artists || []).some((a) => artistOf(x).toLowerCase() === a));
}

/** The last seven days: { total, days: [{ day (0 Sunday), n, part }], top: [name, times], left } or null with little to say. */
export function week(m = memory()) {
  const all = plays(m).filter((x) => x.at > nowS() - 7 * DAY);
  if (all.length < 5) return null;
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(Date.now() - (6 - i) * DAY * 1000), mine = all.filter((x) => new Date(x.at * 1000).toDateString() === d.toDateString()); return { day: d.getDay(), n: mine.length, part: Number((tally(mine, (x) => String(partOf(x.at)))[0] || ["0"])[0]) }; });
  return { total: all.length, days, top: tally(all)[0] };
}

/** What it learned, in words, each with the key that forgets it. */
export function facts(m = memory()) {
  const all = plays(m), out = [];
  const when = [["En las mañanas pones a ", "In the morning you play "], ["En las tardes pones a ", "In the afternoon you play "], ["En las noches pones a ", "At night you play "]];
  when.forEach(([es, en], part) => { const top = tally(all.filter((x) => partOf(x.at) === part))[0]; if (top && top[1] >= 3) out.push({ key: "part:" + part + ":" + top[0], es: es + top[0], en: en + top[0], why: ["Lo noté: " + top[1] + " canciones", "I noticed: " + top[1] + " songs"] }); });
  const skipped = tally(m.log.filter((x) => x[2] === SKIPPED && m.songs[x[0]]).map((x) => m.songs[x[0]]))[0];
  if (skipped && skipped[1] >= 4) out.push({ key: "skip:" + skipped[0], es: "Saltas a " + skipped[0], en: "You skip " + skipped[0], why: ["Lo noté: " + skipped[1] + " veces", "I noticed: " + skipped[1] + " times"] });
  m.less.filter((x) => !/^[A-Za-z0-9_-]{11}$/.test(x) || m.songs[x]).slice(-6).forEach((x) => { const name = m.songs[x] ? m.songs[x].t : x; out.push({ key: "less:" + x, es: "Menos de " + name, en: "Less of " + name, why: ["Me lo dijiste", "You told me"] }); });
  m.rules.forEach((r, i) => out.push({ key: "rule:" + i, es: r.say, en: r.say, why: ["Me lo dijiste", "You told me"] }));
  return out.slice(0, 12);
}
export function forget(key) {
  const [kind, ...rest] = key.split(":"), name = rest.join(":");
  remember((m) => {
    if (kind === "less") m.less = m.less.filter((x) => x !== name);
    if (kind === "rule") m.rules.splice(Number(name), 1);
    const drop = kind === "part" ? [name.slice(2), Number(name[0])] : kind === "skip" ? [name] : null;
    if (drop) m.log = m.log.filter((x) => { const s = m.songs[x[0]]; return !(s && artistOf(s) === drop[0] && (kind === "skip" ? x[2] === SKIPPED : partOf(x[1]) === drop[1])); });
  });
}
export function forgetAll() { write("memory", {}); write("similar", {}); write("tastes", {}); }
