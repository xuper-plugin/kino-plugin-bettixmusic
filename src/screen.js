// The screens: Home, search, my music and the page of an artist, album, playlist or genre.
import { pendingRail } from "./events.js";
import { favArtists, favs, recentCats, recents } from "./library.js";
import { RAILS } from "./music.js";
import { savedSongs } from "./offline.js";
import { ART, FILL, PAD, artistCards, card, col, empty, ev, failed, genreGrid, hero, label, openArg, pic, playButtons, rail, row, searchField, section, skeleton, songCards, songList, spotlight, text, tw } from "./widgets.js";

function homeView(st) {
  const h = st.home;
  if (st.failed) return [failed()];
  if (!h) return skeleton();
  const heard = recents(), cats = recentCats().filter((c) => h.genres.some((g) => g.id === c.id));
  return [
    ...(h.songs.length ? [hero(h)] : []),
    ...(h.songs.length > 1 ? [spotlight(h.songs)] : []),
    { type: "TextButton", key: "goSearch", icon: "search", ...label("Buscar canción, artista o álbum", "Find a song, artist or album"), onPressed: ev("tab", "search") },
    ...(h.genres.length ? [rail("quick", [{ id: "favs", t: "Mis favoritas" }, ...h.genres].slice(0, 12).map((g, n) => ({ type: "TextButton", key: "qk" + n, ...(n ? { labelText: g.t } : { icon: "heart", ...label("Mis favoritas", "My favorites") }), onPressed: n ? ev("go", openArg("genre", g)) : ev("tab", "mine") })))] : []),
    ...(h.artists.length ? [section("art", "Artistas populares", "Popular artists", [artistCards(h.artists, "homeArtists", true)])] : []),
    ...(heard.length ? [section("rec", "Escuchadas recientemente", "Recently played", [songCards(heard, "recents")], ["Ver todas", "See all", ev("tab", "mine")])] : []),
    ...(h.songs.length ? [section("top", "Canciones más escuchadas", "Most played songs", [songList(h.songs.slice(0, 10), "home", true)], ["Ver todas", "See all", ev("go", "top||" + h.hero.t)])] : []),
    ...h.genres.slice(0, RAILS).filter((g) => (st.rails || {})[g.id] && st.rails[g.id].length).map((g, n) => section("rail" + n, g.t, g.t, [songCards(st.rails[g.id], "rail:" + g.id)], ["Ver todas", "See all", ev("go", openArg("genre", g))])),
    ...(cats.length ? [section("cats", "Tus categorías recientes", "Your recent categories", [rail("catsR", cats.map((g, n) => ({ type: "Button", variant: "secondary", key: "rc" + n, labelText: g.t, onPressed: ev("go", openArg("genre", g)) })))])] : []),
    ...(h.genres.length ? [section("gen", "Categorías", "Categories", [genreGrid(h.genres.slice(0, 24))], ["Ver todas", "See all", ev("tab", "search")])] : []),
  ];
}

export const KINDS = [["songs", "Canciones", "Songs"], ["artists", "Artistas", "Artists"], ["albums", "Álbumes", "Albums"], ["playlists", "Playlists", "Playlists"]];
function resultsView(st) {
  const r = st.res, pick = st.kind || "all";
  if (r.failed) return [failed()];
  const found = KINDS.filter(([k]) => (r[k] || []).length);
  if (!found.length) return [empty("none", "search", ["Sin resultados", "No results"], ["Prueba con otro nombre.", "Try another name."])];
  const draw = {
    songs: (l) => songList(pick === "all" ? l.slice(0, 6) : l, "res"),
    artists: (l) => artistCards(l.slice(0, 20), "resArtists"),
    albums: (l) => rail("r-albums", l.slice(0, 20).map((x) => card("al", x, ev("go", openArg("album", x))))),
    playlists: (l) => rail("r-lists", l.slice(0, 20).map((x) => card("pl", x, ev("go", openArg("playlist", x))))),
  };
  return [
    { type: "SingleChildScrollView", key: "kindS", direction: "horizontal", children: [{ type: "Chips", key: "kind", value: found.some(([k]) => k === pick) ? pick : "all", onChanged: "kind", options: [{ value: "all", label: "Todo", labelEn: "All" }, ...found.map(([value, es, en]) => ({ value, label: es, labelEn: en }))] }] },
    ...found.filter(([k]) => pick === "all" || !found.some(([f]) => f === pick) || k === pick).map(([k, es, en]) => section("s-" + k, es, en, [draw[k](r[k])], k === "songs" && pick === "all" && r.songs.length > 6 ? ["Ver todas", "See all", ev("kind", "songs")] : null))];
}
function searchView(st) {
  const out = [searchField(st)];
  if ((st.sug || []).length) return [...out, col("sug", st.sug.map((t, n) => ({ type: "ListTile", key: "sg" + n, dense: true, title: t, leading: { type: "Icon", name: "search", color: "muted" }, onTap: ev("search", t) })))];
  if (st.res) return [...out, ...resultsView(st)];
  return [...out, ...(st.home && st.home.genres.length ? [section("gen", "Categorías", "Categories", [genreGrid(st.home.genres)])] : [])];
}

function mineView() {
  const liked = favs(), artists = favArtists().slice(0, 12), heard = recents(), saved = savedSongs();
  if (!liked.length && !artists.length && !heard.length && !saved.length) return [empty("mineNone", "heart", ["Aquí va tu música", "Your music goes here"], ["Toca el corazón de una canción o un artista para guardarlo.", "Tap the heart on a song or artist to save it."])];
  return [
    ...(liked.length ? [{ type: "Stack", key: "favCard", radius: "large", children: [
      { type: "Image", key: "favBg", url: ART + "hero.png", fit: "cover", alt: "", positioned: FILL },
      col("favIn", [text("favT", "Favoritas", "h2", { bold: true, textEn: "Favorites" }), { type: "Text", key: "favN", style: "caption", ...tw(liked.length === 1 ? "1 canción" : liked.length + " canciones", liked.length === 1 ? "1 song" : liked.length + " songs") }, playButtons("favP", "favs")], { gap: 8, padding: 16 })] },
    songList(liked, "favs")] : []),
    ...(artists.length ? [section("myArt", "Artistas que sigues", "Artists you follow", [artistCards(artists, "favArtists")])] : []),
    ...(saved.length ? [section("sav", "Listas para escuchar sin conexión", "Ready to play offline", [songCards(saved, "saved")], ["Borrar", "Clear", ev("clearSaved")])] : []),
    ...(heard.length ? [section("rec", "Escuchadas recientemente", "Recently played", [songCards(heard, "recents")], ["Borrar", "Clear", ev("clearRecents")])] : []),
  ];
}

function detailView(st) {
  const d = st.detail;
  if (d.failed) return [failed()];
  if (d.loading) return skeleton();
  const round = d.type === "artist" ? { radius: "full" } : {};
  const kind = { artist: ["Artista", "Artist"], album: ["Álbum", "Album"], playlist: ["Playlist", "Playlist"], genre: ["Categoría", "Category"], top: ["Tendencias", "Trending"] }[d.type];
  return [
    { type: "Stack", key: "dHead", radius: "large", children: [
      { type: "Image", key: "dBg", url: ART + "hero.png", fit: "cover", alt: "", positioned: FILL },
      col("dIn", [row("dRow", [
        ...(d.i ? [pic("dI", d.i, 120, round)] : []),
        col("dTx", [{ type: "Text", key: "dK", style: "label", bold: true, ...tw(kind[0], kind[1]) }, text("dT", d.t, "h2", { bold: true, maxLines: 2 }), ...(d.a ? [text("dA", d.a, "caption", { maxLines: 2 })] : [])], { flex: 1, gap: 4 })], { gap: 16 }),
      ...(d.songs.length ? [playButtons("dP", "detail")] : [])], { gap: 16, padding: 16 })] },
    ...(d.songs.length ? [section("dSongs", d.type === "artist" ? "Canciones populares" : "Canciones", d.type === "artist" ? "Popular songs" : "Songs", [songList(d.songs, "detail", d.type === "top")], d.type === "artist" && d.more && !d.all ? ["Ver todas", "See all", ev("allSongs")] : null)]
      : (d.playlists || []).length ? [] : [empty("dNone", "music", ["No hay canciones aquí", "No songs here"], ["Vuelve más tarde.", "Check back later."])]),
    ...((d.albums || []).length ? [section("dAlb", "Álbumes y sencillos", "Albums and singles", [rail("r-dAlb", d.albums.map((x) => card("da", x, ev("go", openArg("album", x)))))])] : []),
    ...((d.playlists || []).length ? [section("dPl", "Playlists", "Playlists", [rail("r-dPl", d.playlists.map((x) => card("dp", x, ev("go", openArg("playlist", x)))))])] : []),
    ...((d.similar || []).length ? [section("dSim", "Artistas similares", "Similar artists", [artistCards(d.similar, "similar")])] : []),
  ];
}

export async function screen(ctx) {
  const st = (ctx && ctx.state) || {};
  const tab = st.tab || "home", d = st.detail;
  const inner = d || tab !== "home";
  const body = d ? detailView(st) : tab === "search" ? searchView(st) : tab === "mine" ? mineView() : homeView(st);
  return { type: "Scaffold", ...(pendingRail(st) ? { every: { ms: 1000, event: "tick" } } : {}), ...(inner ? { onBack: "back" } : {}),
    appBar: { type: "AppBar", mergeWithKinoBar: true, dense: true, divider: false,
      leading: { type: "IconButton", key: "close", icon: "arrow_back", ...label("Volver", "Back"), onPressed: inner ? ev("back") : { go: { close: true } } },
      title: { type: "Text", key: "brand", style: "h4", bold: true, text: "BettixMusic" } },
    bottomNavigationBar: { type: "NavigationBar", key: "tabs", value: tab, onChanged: "tab", items: [
      { key: "home", icon: "home", label: "Inicio", labelEn: "Home" }, { key: "search", icon: "search", label: "Buscar", labelEn: "Search" }, { key: "mine", icon: "heart", label: "Mi música", labelEn: "My music" }] },
    body: { type: "SingleChildScrollView", key: "body-" + (d ? d.type + "-" + (d.id || d.t).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60) : tab), flex: 1, gap: 24, crossAxisAlignment: "stretch",
      padding: { compact: { top: 8, bottom: 24, x: PAD.compact }, expanded: { top: 8, bottom: 32, x: PAD.expanded } }, children: body } };
}
