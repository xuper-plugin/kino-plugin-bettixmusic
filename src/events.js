// What each press does.
import { fromWords, teach } from "./ai.js";
import { explore, keepPage, pageOf, plant, readNext, similar, taste } from "./discover.js";
import { favArtists, favs, known, putFirst, recents, shuffled, startPlay, toggle, write } from "./library.js";
import { addTo, dropList, listById, newList, takeFrom } from "./lists.js";
import { artistOf, forget, forgetAll, plays, remember, tally } from "./memory.js";
import { MAX_ROWS, album, artist, bringPart, genre, homeData, homeNow, listOf, playlist, related, searchIn, suggestions } from "./music.js";
import { clearSaved, savedSongs } from "./offline.js";
import { KINDS, isNew } from "./screen.js";
import { mixes, stationOf, stations } from "./stations.js";
import { tw } from "./words.js";

const gone = (e, state) => { kino.log("screen:", (e && (e.code || e.message)) || "error"); return { state }; };
const again = () => ({ state: { drawn: Date.now() } }); // what changed is in the storage: draw it
const tops = () => tally(plays()).slice(0, 12).map((x) => x[0]);

// An answer with this state and, once on a phone, the pop-up that offers Music's icon for the Home screen.
function withOffer(state, may) {
  if (!may || kino.device === "tv" || kino.storage.get("pinAsked")) return { state };
  kino.storage.set("pinAsked", "1");
  return { state: { ...state, pin: 1 }, ui: [{ open: "pin" }] };
}
async function loadHome(force) {
  try { await homeData(force); return withOffer({ failed: null, drawn: Date.now() }, !force && !isNew()); } catch (e) { return gone(e, { failed: true }); }
}

async function loadDetail(type, id, name) {
  const page = { favs: async () => ({ songs: favs().slice(0, MAX_ROWS) }), mine: async () => ({ songs: (listById(id) || { songs: [] }).songs.slice(0, MAX_ROWS) }), top: async () => ({ songs: (await homeData()).songs }), genre, playlist, album, artist }[type], found = await page(id);
  return { type, id, ...found, t: found.t || name };
}
async function open(st, arg) {
  const [type, id, ...rest] = arg.split("|"), name = rest.join("|");
  const cur = st.detail, trail = cur && !cur.failed ? [...(st.trail || []), [cur.type, cur.id, cur.t].join("|")].slice(-10) : st.trail || [];
  try {
    const detail = await loadDetail(type, id, name);
    if (type !== "genre" && type !== "top" && type !== "mine" && type !== "favs") putFirst("opened", { type, id, t: detail.t, i: detail.i || "" }, 12);
    return { state: { page: null, detail, trail } };
  } catch (e) { return gone(e, { detail: { type, id, t: name, failed: true, songs: [] }, trail }); }
}

// [kind]: one of KINDS, or "all". What was found before for the same words stays.
async function search(st, q, kind = st.kind || "all") {
  if (!q) return { state: { q: "", res: null, sug: null, kind } };
  const same = st.q === q && st.res && !st.res.failed ? st.res : {}, need = KINDS.map(([k]) => k).filter((k) => (kind === "all" || k === kind) && !same[k]);
  const all = await Promise.allSettled(need.map((k) => searchIn(k, q))), on = { tab: "search", page: null, detail: null, trail: [], q, inputs: { q }, sug: null, kind };
  if (need.length && all.every((x) => x.status === "rejected")) return gone(all[0].reason, { ...on, res: { failed: true } });
  return { state: { ...on, res: { ...same, ...Object.fromEntries(need.map((k, n) => [k, all[n].status === "fulfilled" ? all[n].value.slice(0, MAX_ROWS) : []])) } } };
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

// The first time. A pick brings a few artists like it, and its page is kept: its songs are where the stations start.
const poolOf = (st) => st.pool || ((homeNow() || {}).artists || []);
async function bringLike(st) {
  const on = st.picked || [], x = on.find((y) => !y.seen);
  if (!x) return null;
  const picked = on.map((y) => (y.id === x.id ? { ...y, seen: true } : y));
  try {
    const page = await artist(x.id), pool = poolOf(st), have = new Set([...pool, ...on].map((y) => y.id)), at = pool.findIndex((y) => y.id === x.id) + 1;
    keepPage(x.id, page);
    return { state: { picked, pool: [...pool.slice(0, at), ...page.similar.filter((y) => !have.has(y.id)).slice(0, 3).map(({ id, t, i }) => ({ id, t, i })), ...pool.slice(at)].slice(0, 80) } };
  } catch (e) { return gone(e, { picked }); }
}
async function firstFind(st, q) {
  if (!q) return { state: { pool: null, from: "here", turn: 0 } };
  try { return { state: { pool: (await searchIn("artists", q)).map(({ id, t, i }) => ({ id, t, i })), turn: 0, from: null } }; } catch (e) { return { ...gone(e, {}), toast: tw("No se pudo buscar. Revisa tu conexión.", "Could not search. Check your connection.") }; }
}
// The artists of a genre: those of the songs on its page.
async function firstKind(id) {
  if (!id || id === "here") return { state: { pool: null, from: "here", turn: 0 } };
  try {
    const by = new Map();
    for (const x of (await genre(id)).songs) if (x.p && !by.has(x.p)) by.set(x.p, { id: x.p, t: artistOf(x), i: x.i });
    return { state: { pool: [...by.values()], from: id, turn: 0 } };
  } catch (e) { return { ...gone(e, {}), toast: tw("No se pudo cargar. Prueba otro.", "Could not load. Try another.") }; }
}
async function begin(st) {
  const picks = (st.picked || []).map(({ id, t, i }) => ({ id, t, i })), songs = await Promise.all(picks.map(async (x) => (pageOf(x.id) || (await artist(x.id).catch(() => ({ songs: [] })))).songs));
  picks.forEach((x, n) => plant(x.t, songs[n]));
  remember((m) => { m.picks = picks; });
  for (const list of songs.slice(0, 3)) await explore(list[0]); // a page brings five songs: too few for a station that lasts
  const list = favArtists();
  write("favArtists", [...picks.filter((x) => !list.some((y) => y.id === x.id)), ...list]);
  return { ...withOffer({ picked: null, pool: null, drawn: Date.now() }, true), toast: tw("Listo. Mientras más oyes, mejor atino.", "Done. The more you hear, the better I get.") };
}

function listNamed(st, name) {
  const lists = { home: () => (homeNow() || {}).songs, detail: () => st.detail && st.detail.songs, res: () => st.res && st.res.songs, ask: () => st.ask && st.ask.mix && st.ask.mix.songs, best: () => { const y = taste(); return y && y.best && y.best.songs; }, favs, recents, saved: savedSongs };
  if (name.startsWith("because:")) { const who = name.slice(8); return similar().filter((x) => x.from === who && artistOf(x) !== who); }
  return listOf(lists[name] ? lists[name]() : []);
}

export async function screenEvent(e) {
  const st = (e && e.state) || {};
  const raw = e.value != null && typeof e.value !== "object" ? e.value : Array.isArray(e.value) ? e.value[0] : e.arg;
  const val = String(raw == null ? "" : raw).trim(), cut = val.lastIndexOf("|"), list = val.slice(0, cut), id = val.slice(cut + 1);
  switch (e.name) {
    case "open": return loadHome();
    case "shown": return again();
    case "go": return open(st, val);
    case "tick": if ((st.picked || []).some((x) => !x.seen)) return bringLike(st);
      return (await bringPart(tops())) || (await readNext()) ? again() : null;
    case "retry": {
      const d = st.detail;
      if (d) return open({ ...st, detail: null }, [d.type, d.id, d.t].join("|"));
      return st.tab === "search" && st.q ? search(st, st.q) : loadHome(true);
    }
    case "tab": return { state: { tab: val || "home", page: null, detail: null, trail: [] } };
    case "song": {
      const x = listNamed(st, list).find((y) => y.id === id) || known(id);
      return x ? { state: { page: "song", song: x, songOf: list === "detail" && st.detail && st.detail.type === "mine" ? st.detail.id : null } } : null;
    }
    case "songFav": return st.song ? { state: { page: null }, toast: toggle("favs", st.song, 200) ? tw("Guardada en favoritas.", "Added to favorites.") : tw("Quitada de favoritas.", "Removed from favorites.") } : null;
    case "songLess": if (!st.song) return null; remember((m) => { m.less = [...new Set([...m.less, st.song.id])].slice(-80); }); return { state: { page: null }, toast: tw("Anotado: menos de esto.", "Noted: less of this.") };
    case "songOut": takeFrom(st.songOf, st.song.id); return { state: { page: null }, toast: tw("Quitada de la lista.", "Removed from the playlist.") };
    case "songRadio": try { return startPlay([st.song, ...(await related(st.song.id)).filter((x) => x.id !== st.song.id)]); } catch (x) { return { ...gone(x, {}), toast: tw("No se pudo ahora. Prueba en un momento.", "Not now. Try in a moment.") }; }
    case "addTo": { const l = listById(val); return l && st.song ? { state: { page: null }, toast: addTo(val, st.song) ? tw("Agregada a «" + l.t + "».", "Added to «" + l.t + "».") : tw("Ya estaba en «" + l.t + "».", "Already in «" + l.t + "».") } : null; }
    case "newList": {
      if (!val) return null;
      const withSong = st.page === "song" && st.song, l = newList(val, withSong ? [st.song] : []);
      return { state: { page: null, inputs: { sn: "", ml: "" }, drawn: Date.now() }, toast: withSong ? tw("Creada «" + l.t + "» con esta canción.", "Created «" + l.t + "» with this song.") : tw("Creada «" + l.t + "».", "Created «" + l.t + "».") };
    }
    case "copyList": { const d = st.detail; if (!d || !d.songs.length) return null; newList(d.t, d.songs); return { toast: tw("Copiada a tus listas.", "Copied to your playlists.") }; }
    case "dropList": dropList(st.detail.id); return { state: { detail: null, trail: [] }, toast: tw("Lista borrada.", "Playlist deleted.") };
    case "page": return { state: { page: val, ask: null, detail: null, trail: [] } };
    case "back": {
      const trail = [...(st.trail || [])], last = trail.pop();
      if (st.page === "song") return { state: { page: null } };
      if (st.detail && last) { const r = await open({ ...st, detail: null, trail }, last); return { state: { ...r.state, trail } }; }
      if (st.detail) return { state: { detail: null, trail: [] } };
      return { state: st.page ? { page: null, ask: null } : { tab: "home" } };
    }
    case "tune": return { state: { at: val } };
    case "turn": { const all = stations(), at = Math.max(0, all.findIndex((s) => s.id === st.at)), to = all[at + Number(val)]; return to ? { state: { at: to.id } } : null; }
    case "station": return startPlay((stationOf(val) || { songs: [] }).songs);
    case "mix": return startPlay((mixes().find((x) => x.id === val) || { songs: [] }).songs);
    case "pick": {
      const on = st.picked || [], x = poolOf(st).find((y) => y.id === val);
      if (on.some((y) => y.id === val)) return { state: { picked: on.filter((y) => y.id !== val) } };
      return x ? { state: { picked: [...on, { id: x.id, t: x.t, i: x.i }].slice(-10) } } : null;
    }
    case "firstFind": return firstFind(st, val);
    case "firstKind": return firstKind(val);
    case "firstMore": return { state: { turn: (st.turn || 0) + 1 } };
    case "picked": return begin(st);
    case "skip": return withOffer({ skipped: true }, true);
    case "ask": return askFor(st, val.slice(0, 200));
    case "keep": { const x = st.ask && st.ask.mix; if (!x) return null; remember((m) => { m.made = [{ id: x.id, name: x.name, why: x.why, look: x.look, words: x.words, songs: x.songs.slice(0, 24).map(({ w, ...y }) => y) }, ...m.made].slice(0, 8); }); return { ...again(), toast: tw("Guardada. La tienes en el dial.", "Kept. It is on the dial.") }; }
    case "unkeep": remember((m) => { m.made = m.made.filter((x) => x.id !== val); }); return again();
    case "teach": if (val.length < 4) return null; await teach(val); return { state: { drawn: Date.now(), inputs: { tq: "" } }, toast: tw("Anotado.", "Noted.") };
    case "forget": forget(val); return again();
    case "forgetAll": forgetAll(); return { state: { page: null, at: null, drawn: Date.now() }, toast: tw("Borrado. Empezamos de cero.", "Erased. We start over.") };
    case "kind": return st.q ? search(st, st.q, val || "all") : { state: { kind: val || "all" } };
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
