// What each press does.
import { fromWords, teach } from "./ai.js";
import { plant, similar } from "./discover.js";
import { favArtists, favs, known, putFirst, recents, shuffled, startPlay, toggle, write } from "./library.js";
import { artistOf, forget, forgetAll, plays, remember, tally } from "./memory.js";
import { MAX_ROWS, album, artist, bringPart, genre, homeData, homeNow, listOf, playlist, searchIn, suggestions } from "./music.js";
import { clearSaved, savedSongs } from "./offline.js";
import { KINDS } from "./screen.js";
import { mixes, stationOf, stations } from "./stations.js";
import { tw } from "./words.js";

const gone = (e, state) => { kino.log("screen:", (e && (e.code || e.message)) || "error"); return { state }; };
const again = () => ({ state: { drawn: Date.now() } }); // what changed is in the storage: draw it
const tops = () => tally(plays()).slice(0, 12).map((x) => x[0]);

async function loadHome(force) {
  try { await homeData(force); return { state: { failed: null, drawn: Date.now() } }; } catch (e) { return gone(e, { failed: true }); }
}

async function loadDetail(type, id, name) {
  const page = { top: async () => ({ songs: (await homeData()).songs }), genre, playlist, album, artist }[type], found = await page(id);
  return { type, id, ...found, t: found.t || name };
}
async function open(st, arg) {
  const [type, id, ...rest] = arg.split("|"), name = rest.join("|");
  const cur = st.detail, trail = cur && !cur.failed ? [...(st.trail || []), [cur.type, cur.id, cur.t].join("|")].slice(-10) : st.trail || [];
  try {
    const detail = await loadDetail(type, id, name);
    if (type !== "genre" && type !== "top") putFirst("opened", { type, id, t: detail.t, i: detail.i || "" }, 12);
    return { state: { detail, trail } };
  } catch (e) { return gone(e, { detail: { type, id, t: name, failed: true, songs: [] }, trail }); }
}

async function search(st, q) {
  if (!q) return { state: { q: "", res: null, sug: null } };
  const all = await Promise.allSettled(KINDS.map(([k]) => searchIn(k, q)));
  if (all.every((x) => x.status === "rejected")) return gone(all[0].reason, { tab: "search", page: null, detail: null, q, inputs: { q }, sug: null, res: { failed: true } });
  const [songs, artists, albums, playlists] = all.map((x) => (x.status === "fulfilled" ? x.value : []));
  return { state: { tab: "search", page: null, detail: null, trail: [], q, inputs: { q }, sug: null, kind: "all", res: { songs: songs.slice(0, MAX_ROWS), artists, albums, playlists } } };
}

// «+Más movida» changes the station on screen; anything else asks for a new one.
async function askFor(st, said) {
  const more = said.startsWith("+"), before = more && st.ask && st.ask.mix, words = more ? said.slice(1) : said;
  if (!words) return null;
  try {
    const mix = await fromWords(words, before ? { emisora: before.name, pedido: before.words, canciones: before.songs.slice(0, 8).map((x) => x.t + " - " + x.a) } : null);
    return { state: { page: "ask", detail: null, ask: { words, mix: { ...mix, id: String(Date.now()), ...(before ? { words: before.words + ". " + words } : {}) } }, inputs: { aq: "" } } };
  } catch (e) { return gone(e, { page: "ask", detail: null, ask: { words, failed: true }, inputs: { aq: "" } }); }
}

// The artists picked the first time: their songs are where the stations start.
async function begin(st) {
  const h = homeNow(), picks = ((h && h.artists) || []).filter((x) => (st.picked || []).includes(x.id)).slice(0, 5);
  const pages = await Promise.allSettled(picks.map((x) => artist(x.id)));
  pages.forEach((r, n) => { if (r.status === "fulfilled") plant(picks[n].t, r.value.songs); });
  remember((m) => { m.picks = picks; });
  const list = favArtists();
  write("favArtists", [...picks.filter((x) => !list.some((y) => y.id === x.id)), ...list]);
  return { state: { picked: null, drawn: Date.now() }, toast: tw("Listo. Mientras más oyes, mejor atino.", "Done. The more you hear, the better I get.") };
}

function listNamed(st, name) {
  const lists = { home: () => (homeNow() || {}).songs, detail: () => st.detail && st.detail.songs, res: () => st.res && st.res.songs, ask: () => st.ask && st.ask.mix && st.ask.mix.songs, favs, recents, saved: savedSongs };
  if (name.startsWith("because:")) { const who = name.slice(8); return similar().filter((x) => x.from === who && artistOf(x) !== who); }
  return listOf(lists[name] ? lists[name]() : []);
}

export async function screenEvent(e) {
  const st = (e && e.state) || {};
  const raw = e.value != null && typeof e.value !== "object" ? e.value : Array.isArray(e.value) ? e.value[0] : e.arg;
  const val = String(raw == null ? "" : raw).trim(), cut = val.lastIndexOf("|"), list = val.slice(0, cut), id = val.slice(cut + 1);
  switch (e.name) {
    case "open": return loadHome();
    case "go": return open(st, val);
    case "tick": return (await bringPart(tops())) ? again() : null;
    case "retry": {
      const d = st.detail;
      if (d) return open({ ...st, detail: null }, [d.type, d.id, d.t].join("|"));
      return st.tab === "search" && st.q ? search(st, st.q) : loadHome(true);
    }
    case "tab": return { state: { tab: val || "home", page: null, detail: null, trail: [] } };
    case "page": return { state: { page: val, ask: null, detail: null, trail: [] } };
    case "back": {
      const trail = [...(st.trail || [])], last = trail.pop();
      if (st.detail && last) { const r = await open({ ...st, detail: null, trail }, last); return { state: { ...r.state, trail } }; }
      if (st.detail) return { state: { detail: null, trail: [] } };
      return { state: st.page ? { page: null, ask: null } : { tab: "home" } };
    }
    case "tune": return { state: { at: val } };
    case "turn": { const all = stations(), at = Math.max(0, all.findIndex((s) => s.id === st.at)), to = all[at + Number(val)]; return to ? { state: { at: to.id } } : null; }
    case "station": return startPlay((stationOf(val) || { songs: [] }).songs);
    case "mix": return startPlay((mixes().find((x) => x.id === val) || { songs: [] }).songs);
    case "pick": { const on = st.picked || []; return { state: { picked: on.includes(val) ? on.filter((x) => x !== val) : [...on, val].slice(-5) } }; }
    case "picked": return begin(st);
    case "skip": return { state: { skipped: true } };
    case "ask": return askFor(st, val.slice(0, 200));
    case "keep": { const x = st.ask && st.ask.mix; if (!x) return null; remember((m) => { m.made = [{ id: x.id, name: x.name, why: x.why, look: x.look, words: x.words, songs: x.songs.slice(0, 24).map(({ w, ...y }) => y) }, ...m.made].slice(0, 8); }); return { ...again(), toast: tw("Guardada. La tienes en el dial.", "Kept. It is on the dial.") }; }
    case "unkeep": remember((m) => { m.made = m.made.filter((x) => x.id !== val); }); return again();
    case "teach": if (val.length < 4) return null; await teach(val); return { state: { drawn: Date.now(), inputs: { tq: "" } }, toast: tw("Anotado.", "Noted.") };
    case "forget": forget(val); return again();
    case "forgetAll": forgetAll(); return { state: { page: null, at: null, drawn: Date.now() }, toast: tw("Borrado. Empezamos de cero.", "Erased. We start over.") };
    case "kind": return { state: { kind: val || "all" } };
    case "typing":
      if (val.length < 3) return { state: { sug: null } };
      try { return { state: { sug: await suggestions(val) } }; } catch (x) { return gone(x, { sug: null }); }
    case "search": return search(st, val.slice(0, 80));
    case "play": { const l = listNamed(st, list), at = l.findIndex((x) => x.id === id); return startPlay(at < 0 ? [] : l.slice(at)); }
    case "playAll": return startPlay(listNamed(st, val));
    case "shuffle": return startPlay(shuffled(listNamed(st, val)));
    case "fav": {
      const x = listNamed(st, list).find((y) => y.id === id) || known(id);
      return x ? { ...again(), toast: toggle("favs", x, 200) ? tw("Guardada en favoritas.", "Added to favorites.") : tw("Quitada de favoritas.", "Removed from favorites.") } : null;
    }
    case "favArtist": {
      const d = st.detail;
      return d && d.type === "artist" ? { ...again(), toast: toggle("favArtists", { id: d.id, t: d.t, i: d.i }, 100) ? tw("Ahora sigues a " + d.t + ".", "You follow " + d.t + " now.") : tw("Ya no sigues a " + d.t + ".", "You unfollowed " + d.t + ".") } : null;
    }
    case "allSongs":
      try { const { songs } = await playlist(st.detail.more); return { state: { detail: { ...st.detail, all: true, ...(songs.length ? { songs } : {}) } } }; } catch (x) { return gone(x, {}); }
    case "clearSaved": clearSaved(); return again();
    case "clearRecents": write("recents", []); return again();
    default: return null;
  }
}
