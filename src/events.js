// What each press does.
import { favArtists, favs, putFirst, recents, shuffled, startPlay, toggle, write } from "./library.js";
import { MAX_ROWS, RAILS, album, artist, genre, homeData, listOf, playlist, railOf, searchIn, suggestions } from "./music.js";
import { clearSaved, savedSongs } from "./offline.js";
import { KINDS } from "./screen.js";
import { tw } from "./widgets.js";

const gone = (e, state) => { kino.log("screen:", (e && (e.code || e.message)) || "error"); return { state }; };

async function loadHome(force) {
  try { return { state: { failed: null, rails: {}, home: await homeData(force) } }; } catch (e) { return gone(e, { failed: true }); }
}

// The genre rows arrive one by one after the Home is drawn.
export const pendingRail = (st) => (st.home && !st.detail && (st.tab || "home") === "home" ? st.home.genres.slice(0, RAILS).find((g) => !(st.rails || {})[g.id]) : null);
async function nextRail(st) {
  const g = pendingRail(st);
  if (!g) return null;
  try { return { state: { rails: { ...st.rails, [g.id]: await railOf(g.id) } } }; } catch (e) { return gone(e, { rails: { ...st.rails, [g.id]: [] } }); }
}

async function loadDetail(type, id, name, home) {
  const page = { top: async () => ({ songs: (home || (await homeData())).songs }), genre, playlist, album, artist }[type], found = await page(id);
  return { type, id, ...found, t: found.t || name };
}

async function open(st, arg) {
  const [type, id, ...rest] = arg.split("|"), name = rest.join("|");
  const cur = st.detail, trail = cur && !cur.failed ? [...(st.trail || []), [cur.type, cur.id, cur.t].join("|")].slice(-10) : st.trail || [];
  try {
    const detail = await loadDetail(type, id, name, st.home);
    if (type === "genre") putFirst("cats", { id, t: name }, 6);
    return { state: { detail, trail } };
  } catch (e) { return gone(e, { detail: { type, id, t: name, failed: true, songs: [] }, trail }); }
}

async function search(st, q) {
  if (!q) return { state: { q: "", res: null, sug: null } };
  const all = await Promise.allSettled(KINDS.map(([k]) => searchIn(k, q)));
  if (all.every((x) => x.status === "rejected")) return gone(all[0].reason, { tab: "search", detail: null, q, inputs: { q }, sug: null, res: { failed: true } });
  const [songs, artists, albums, playlists] = all.map((x) => (x.status === "fulfilled" ? x.value : []));
  return { state: { tab: "search", detail: null, trail: [], q, inputs: { q }, sug: null, kind: "all", res: { songs: songs.slice(0, MAX_ROWS), artists, albums, playlists } } };
}

function listNamed(st, name) {
  const lists = { home: () => st.home && st.home.songs, detail: () => st.detail && st.detail.songs, res: () => st.res && st.res.songs, favs, recents, saved: savedSongs,
    homeArtists: () => st.home && st.home.artists, resArtists: () => st.res && st.res.artists, similar: () => st.detail && st.detail.similar, favArtists };
  if (name.startsWith("rail:")) return listOf((st.rails || {})[name.slice(5)]);
  return listOf(lists[name] ? lists[name]() : []);
}

export async function screenEvent(e) {
  const st = (e && e.state) || {};
  const raw = e.value != null && typeof e.value !== "object" ? e.value : Array.isArray(e.value) ? e.value[0] : e.arg;
  const val = String(raw == null ? "" : raw).trim(), [list, id] = val.split("|");
  switch (e.name) {
    case "open": return loadHome();
    case "go": return open(st, val);
    case "tick": return nextRail(st);
    case "retry": {
      const d = st.detail;
      if (d) return open({ ...st, detail: null }, [d.type, d.id, d.t].join("|"));
      return st.tab === "search" && st.q ? search(st, st.q) : loadHome(true);
    }
    case "tab": return { state: { tab: val || "home", detail: null, trail: [] } };
    case "back": {
      const trail = [...(st.trail || [])], last = trail.pop();
      if (st.detail && last) { const r = await open({ ...st, detail: null, trail }, last); return { state: { ...r.state, trail } }; }
      return { state: st.detail ? { detail: null, trail: [] } : { tab: "home" } };
    }
    case "kind": return { state: { kind: val || "all" } };
    case "typing":
      if (val.length < 3) return { state: { sug: null } };
      try { return { state: { sug: await suggestions(val) } }; } catch (x) { return gone(x, { sug: null }); }
    case "search": return search(st, val.slice(0, 80));
    case "play": { const l = listNamed(st, list), at = l.findIndex((x) => x.id === id); return startPlay(at < 0 ? [] : l.slice(at)); }
    case "playAll": return startPlay(listNamed(st, val));
    case "shuffle": return startPlay(shuffled(listNamed(st, val)));
    case "fav": {
      const x = listNamed(st, list).find((y) => y.id === id);
      return x ? { state: { favAt: Date.now() }, toast: toggle("favs", x, 200) ? tw("Guardada en favoritas.", "Added to favorites.") : tw("Quitada de favoritas.", "Removed from favorites.") } : null;
    }
    case "favArtist": {
      const x = listNamed(st, list)[Number(id)];
      return x && x.id ? { state: { favAt: Date.now() }, toast: toggle("favArtists", x, 100) ? tw("Ahora sigues a " + x.t + ".", "You follow " + x.t + " now.") : tw("Ya no sigues a " + x.t + ".", "You unfollowed " + x.t + ".") } : null;
    }
    case "allSongs":
      try { const { songs } = await playlist(st.detail.more); return { state: { detail: { ...st.detail, all: true, ...(songs.length ? { songs } : {}) } } }; } catch (x) { return gone(x, {}); }
    case "clearSaved": clearSaved(); return { state: { favAt: Date.now() } };
    case "clearRecents": write("recents", []); return { state: { favAt: Date.now() } };
    default: return null;
  }
}
