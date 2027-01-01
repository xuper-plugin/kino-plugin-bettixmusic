// The screens: the first time, the Home with its stations, asking the AI, search, my music, what it knows, and the page of an artist,
// album, playlist or genre.
import { because, similar, taste, unread } from "./discover.js";
import { favArtists, favs, opened, recents } from "./library.js";
import { listById, lists } from "./lists.js";
import { facts, memory, plays, tally, week } from "./memory.js";
import { homeNow, partLeft } from "./music.js";
import { savedSongs } from "./offline.js";
import { mixes, stations } from "./stations.js";
import { ON_HOME } from "./art.js";
import { DEEP, FAINT, FILL, GOLD, INK, LOOKS, PAPER, SOFT, big, col, dial, card, empty, failed, flow, genreGrid, iconRound, mixCard, openArg, mayPlay, openCards, pageHead, people, pic, playableCards, quick, rail, row, safeKey, section, skeleton, songCards, songList, stationHero, text, waves } from "./widgets.js";
import { ev, label, tw } from "./words.js";

const AI = "xuper-plugin/kino-plugin-claudia";
// The AI is named only when it is the one that answers.
const aiWords = (c) => c.claudia ? ["Pídele música a ClaudIA", "Ask ClaudIA for music"] : ["Pide música con tus palabras", "Ask for music in your words"];
const ASKS = [["Para manejar de noche", "For driving at night"], ["Algo que no conozca", "Something I do not know"], ["Para cocinar en familia", "For cooking with the family"], ["Viejitas pero buenas", "Oldies but goodies"]];
const pill = (key, es, en, action) => row(key, [{ type: "Text", key: key + "t", style: "caption", bold: true, maxLines: 1, color: PAPER, ...tw(es, en) }], { padding: { x: 16, y: 12 }, radius: "full", background: SOFT, onTap: action });

/** Whether this is a person it knows nothing of yet: the first screen asks for a few artists. */
export const isNew = (m = memory()) => !m.log.length && !m.picks.length && !m.made.length && !favs().length && !recents().length;

// Music's icon on the phone's Home screen: asked once in a pop-up, and always there in the settings. The press goes straight to Kino, so it
// never waits for a call of ours; Kino says so when the icon is already there.
const ADD_ICON = { go: { addShortcut: true } };
const pinPopup = () => ({ type: "AlertDialog", key: "pin", ...tw("Pon el ícono de Music en tu celular", "Put Music's icon on your phone", "title"), children: [col("pinC", [
  { type: "Image", key: "pinI", url: ON_HOME, fit: "cover", aspect: "32:15", radius: "large", ...tw("El ícono de Music entre las apps de un celular", "Music's icon among a phone's apps", "alt") },
  { type: "Text", key: "pinS", style: "p", ...tw("Queda junto a tus otras apps y abres Music con un toque. También puedes hacerlo después, en Ajustes.", "It sits with your other apps and opens Music with one tap. You can also do it later, in Settings.") },
  { type: "ElevatedButton", key: "pinY", ...label("Poner el ícono", "Put the icon"), onPressed: { ui: [{ close: "pin" }], ...ADD_ICON } },
  { type: "TextButton", key: "pinN", ...label("Ahora no", "Not now"), onPressed: { ui: [{ close: "pin" }] } }], { gap: 12 })] });

// The first time: who do you like? Those heard most here to begin with, others by genre or by name, and, after each pick, some like it.
const SHOWN = 12;
function firstView(st, tv) {
  const h = homeNow(), on = st.picked || [], is = new Set(on.map((x) => x.id));
  if (st.failed && !h) return [failed()];
  if (!h) return skeleton();
  const pool = st.pool || h.artists, from = pool.length > SHOWN ? ((st.turn || 0) * SHOWN) % pool.length : 0, people = pool.slice(from, from + SHOWN), kinds = h.genres.filter((g) => !g.mood);
  return [
    big("ft", tw("¿Qué te\ngusta oír?", "What do\nyou like?"), 34, PAPER, { maxLines: 2 }),
    { type: "Text", key: "fs", style: "p", color: FAINT, ...tw("Toca los artistas que te gusten o búscalos. No hay cuenta: lo que aprendo de ti se queda en este aparato.", "Tap the artists you like, or look them up. There is no account: what I learn of you stays on this device.") },
    { type: "TextField", key: "fq", kind: "search", ...label("Busca un artista", "Look up an artist"), maxLength: 60, value: "", onSubmitted: "firstFind", trailingIcon: "search", onTrailingTap: "firstFind", ...tw("Buscar", "Search", "trailingLabel") },
    { type: "SingleChildScrollView", key: "fkS", direction: "horizontal", children: [{ type: "Chips", key: "fk", value: st.from || "here", onChanged: "firstKind", options: [{ value: "here", label: "De aquí", labelEn: "Local" }, ...kinds.slice(0, 20).map((g) => ({ value: g.id, label: g.t }))] }] },
    ...(on.length ? [rail("fp", on.map((x) => row("fp-" + safeKey(x.id), [pic("fpi-" + safeKey(x.id), x.i, 32, { radius: "full" }), { type: "Text", key: "fpt-" + safeKey(x.id), style: "caption", bold: true, maxLines: 1, color: INK, text: x.t }, { type: "Icon", key: "fpx-" + safeKey(x.id), name: "close", size: 16, color: INK }], { gap: 8, padding: { x: 8, y: 4 }, radius: "full", background: GOLD, onTap: ev("pick", x.id) })), 8)] : []),
    ...(people.length ? [{ type: "GridView", key: "fg", columns: { compact: 3, medium: 5, expanded: 6 }, gap: 12, children: people.map((x, n) => { const k = "f" + n, y = is.has(x.id);
      return col(k, [{ type: "Column", key: k + "B", padding: 4, radius: "full", ...(y ? { background: GOLD } : {}), children: [pic(k + "I", x.i, 96, { radius: "full" })] }, { type: "Text", key: k + "N", style: "caption", bold: true, maxLines: 2, textAlign: "center", text: x.t, ...(y ? { color: GOLD } : {}) }], { gap: 4, crossAxisAlignment: "center", ...(tv && !n ? { autofocus: true } : {}), onTap: ev("pick", x.id) }); }) }]
      : [{ type: "Text", key: "f0", style: "p", ...tw("No encontré a nadie con ese nombre. Prueba a escribirlo de otra forma.", "I found nobody by that name. Try writing it another way.") }]),
    ...(pool.length > SHOWN ? [{ type: "TextButton", key: "fm", icon: "refresh", ...label("Ver otros", "Show others"), onPressed: ev("firstMore") }] : []),
  ];
}
// Always in sight, over the page.
const firstBar = (st, under, pad) => { const n = (st.picked || []).length; return col("fbB", [row("fb", [{ type: "TextButton", key: "fno", ...label("Ahora no", "Not now"), onPressed: ev("skip") }, { type: "ElevatedButton", key: "fgo", flex: 1, enabled: n > 0, ...(n ? label("Armar mis emisoras", "Make my stations") : label("Elige al menos uno", "Pick at least one")), onPressed: ev("picked", undefined, { timeoutMs: 28000 }) }], { gap: 12, padding: { x: pad, y: 12 } }), ...(under ? [{ type: "Spacer", key: "fbS", h: [16, 24, 32, 40, 48, 64, 80, 96, 120, 160].find((v) => v >= under) || 160 }] : [])], { background: DEEP, positioned: { left: 0, right: 0, bottom: 0 } }); };

function weekCard(w) {
  const sizes = [16, 24, 32, 40, 48, 64, 80, 96], most = Math.max(...w.days.map((d) => d.n)), names = [["D", "S"], ["L", "M"], ["M", "T"], ["M", "W"], ["J", "T"], ["V", "F"], ["S", "S"]];
  return col("wk", [
    big("wkT", tw("Esta semana mandó " + w.top[0], "This week it was all " + w.top[0]), 26, INK, { maxLines: 3 }),
    { type: "Text", key: "wkS", style: "p", color: INK, ...tw(w.total + " canciones, " + w.top[1] + " de " + w.top[0] + ".", w.total + " songs, " + w.top[1] + " by " + w.top[0] + ".") },
    { type: "Row", key: "wkB", crossAxisAlignment: "end", gap: 8, children: w.days.map((d, n) => col("wd" + n, [{ type: "Column", key: "wb" + n, h: d.n ? sizes[Math.round((d.n / most) * 7)] : 16, radius: "small", background: d.n ? [LOOKS.sun[0], LOOKS.sky[1], LOOKS.rose[0]][d.part] : LOOKS.paper[0], children: [{ type: "Spacer", key: "wx" + n }] }, { type: "Text", key: "wl" + n, style: "caption", textAlign: "center", color: INK, ...tw(names[d.day][0], names[d.day][1]) }], { flex: 1, gap: 4 })) },
    { type: "ElevatedButton", key: "wkM", ...label("Ver qué más sé de ti", "See what else I know of you"), onPressed: ev("page", "memory") },
  ], { gap: 16, padding: 24, radius: "large", background: PAPER });
}

function homeView(st, c) {
  const h = homeNow();
  if (st.failed && !h) return { head: [], body: [failed()] };
  if (!h) return { head: [], body: skeleton() };
  const m = memory(), all = stations(), at = Math.max(0, all.findIndex((s) => s.id === st.at)), heard = plays(m), tops = tally(heard).map((x) => x[0]);
  mayPlay(all.map((s) => s.songs[0]));
  // What was opened and what was played, the last first and each name once: an album and its song are often called the same, with the same picture.
  const back = [], names = new Set();
  for (const x of [...opened(), ...recents()].sort((p, q) => (q.at || 0) - (p.at || 0))) { const name = x.t.toLowerCase().trim(); if (!names.has(name) && back.length < 6) { names.add(name); back.push(x); } }
  const mine = mixes(), why = because(tops.slice(0, 8), m).slice(0, 2), w = week(m), moods = h.genres.filter((g) => g.mood), kinds = h.genres.filter((g) => !g.mood);
  // What plays in the country is for who it knows nothing of; the rest get what is near the artists they hear.
  const y = taste(m), own = new Set([...tops, ...(y ? y.artists.map((x) => x.t) : [])]), out = (h.news || []).filter((x) => !y || own.has(x.a.split(" · ")[0])), discs = y ? [...out, ...y.albums.filter((x) => !out.some((z) => z.id === x.id))].slice(0, 12) : out;
  const lists = (y ? y.playlists : h.genre && h.genre.playlists.length ? h.genre.playlists : h.lists) || [];
  const askMore = [{ type: "Button", variant: "secondary", key: "hask", icon: "magic", ...label(...aiWords(c)), onPressed: ev("page", "ask") }];
  const quiet = /calm|triste|sad|romance|dormir|sleep|concentr|focus|chill/i, tint = ["#8FE3CF", "#FF9B76", "#B3ABFF", "#F08BE0", GOLD, "#CFC4F2"];
  return {
    head: all.length ? [stationHero(all[at], { ...c, more: askMore }), dial(all, at, c)] : [],
    body: [
      ...(c.tv ? [] : [col("asks", [
        row("ask", [{ type: "Icon", key: "askI", name: "magic", size: 24, color: "#6B2BEA" }, { type: "Text", key: "askT", style: "p", bold: true, color: INK, flex: 1, ...tw(...aiWords(c)) }], { gap: 12, padding: { x: 24, y: 16 }, radius: "full", background: PAPER, onTap: ev("page", "ask") }),
        rail("askR", ASKS.map(([es, en], n) => pill("as" + n, es, en, ev("ask", es, { timeoutMs: 30000 }))), 8)], { gap: 12 })]),
      ...(back.length ? [section("back", "Sigue donde ibas", "Pick up where you were", [{ type: "GridView", key: "backG", columns: { compact: 2, medium: 3, expanded: 3 }, gap: 8, children: back.map(quick) }])] : []),
      ...(mine.length ? [section("mix", "Mezclas para ti", "Mixes for you", [rail("mixR", mine.map((x) => mixCard(x, "mx", ev("mix", x.id))))])] : []),
      ...why.map((x, n) => section("why" + n, "Porque oíste a " + x.artist, "Because you heard " + x.artist, [songCards(x.songs, "because:" + x.artist)])),
      ...(y && y.best ? [section("best", "Lo más escuchado de " + y.best.t, "Most played by " + y.best.t, [songList(y.best.songs.slice(0, 5), "best", true)], ["Ver más", "See more", ev("go", openArg("artist", y.best))])] : []),
      ...(y && y.artists.length ? [section("art", "Artistas para ti", "Artists for you", [people("ar", y.artists)])] : []),
      ...(!y && h.songs.length ? [section("top", "Lo más escuchado aquí", "Most played here", [songList(h.songs.slice(0, 5), "home", true)], ["Ver las " + h.songs.length, "See all " + h.songs.length, ev("go", "top||" + h.hero.t)])] : []),
      ...(moods.length ? [section("mood", "¿Cómo vienes hoy?", "How are you today?", [flow("moodR", moods.slice(0, 9).map((g, n) => ({ ...g, n })), c.w - c.pad * 2, 26, (g) => ({ type: "Text", key: "mo" + g.n, style: "h3", font: quiet.test(g.t) ? "fina" : "fuerte", size: 26, maxLines: 1, color: tint[g.n % tint.length], text: g.t, onTap: ev("go", openArg("genre", g)) }))])] : []),
      ...(discs.length ? [section("new", y ? "Discos para ti" : "Recién salido", y ? "Albums for you" : "Just out", [openCards("nw", "album", discs)])] : []),
      ...(w ? [weekCard(w)] : []),
      ...(y || !h.artists.length ? [] : [section("art", "Los que más suenan aquí", "Who plays most here", [people("ar", h.artists.slice(0, 12))])]),
      ...(lists.length ? [section("lst", y ? "Listas para ti" : "Listas para cada rato", y ? "Playlists for you" : "Lists for every moment", [openCards("ls", "playlist", lists)])] : []),
      ...(kinds.length ? [section("gen", "Explora", "Explore", [genreGrid(kinds.slice(0, c.tv ? 8 : 6))], ["Ver todos", "See all", ev("tab", "search")])] : []),
    ],
  };
}

function askView(st, c) {
  const a = st.ask || {}, x = a.mix, look = LOOKS[(x && x.look) || "sky"], saved = x && memory().made.some((y) => y.id === x.id);
  const field = { type: "TextField", key: "aq", kind: "search", ...label("¿Qué quieres oír?", "What do you want to hear?"), maxLength: 200, value: "", onSubmitted: ev("ask", undefined, { timeoutMs: 30000 }), trailingIcon: "arrow_forward", onTrailingTap: ev("ask", undefined, { timeoutMs: 30000 }), ...tw("Pedir", "Ask", "trailingLabel") };
  const mine = a.words ? [{ type: "Row", key: "aw", mainAxisAlignment: "end", children: [col("awB", [{ type: "Text", key: "awT", style: "p", bold: true, color: INK, text: a.words }], { background: GOLD, padding: { x: 16, y: 12 }, radius: "large", maxWidthFraction: 0.8 })] }] : [];
  if (a.failed) return [pageHead(...aiWords(c)), ...mine, { type: "Text", key: "af", style: "p", ...tw("No me salió nada con eso. Prueba con otras palabras, o en un minuto.", "Nothing came out of that. Try other words, or in a minute.") }, field];
  if (!x) return [pageHead(...aiWords(c)), { type: "Text", key: "ah", style: "p", color: FAINT, ...tw("Dime un momento, un ánimo o un pedazo de la letra. Solo le cuento a la IA los artistas que más oyes y lo que no quieres.", "Tell me a moment, a mood or a piece of the lyrics. I only tell the AI the artists you hear most and what you do not want.") }, field, ...ASKS.map(([es, en], n) => pill("as" + n, es, en, ev("ask", es, { timeoutMs: 30000 })))];
  if (x.kind === "song") return [pageHead("¿Es alguna de estas?", "Is it one of these?", 28), ...mine, songList(x.songs, "ask"), field];
  const w = c.w - c.pad * 2;
  return [pageHead(), ...mine,
    { type: "Stack", key: "ac", h: 240, radius: "large", background: look[0], children: [...waves("acw", look, w, 240, w - 70, 66, 68, 0.8), pic("acI", x.songs[0].i, 120, { w: undefined, h: undefined, radius: "full", positioned: { left: w - 126, top: 10, width: 112, height: 112 } }),
      col("act", [big("acn", { text: x.name }, x.name.length > 20 ? 22 : 28, look[3], { maxLines: 3 }), { type: "Text", key: "acy", style: "caption", maxLines: 2, color: look[3], text: x.why || x.songs.length + " canciones" }], { gap: 8, positioned: { left: 20, right: 96, bottom: 20 } }),
      iconRound("acp", 60, look[3], "play", look[0], ev("playAll", "ask"), label("Escuchar", "Play"), { right: 20, bottom: 20 })] },
    { type: "Row", key: "ab", gap: 8, children: [{ type: "ElevatedButton", key: "abS", icon: saved ? "check" : "bookmark", enabled: !saved, ...(saved ? label("Guardada", "Saved") : label("Guardar como emisora", "Keep as a station")), onPressed: ev("keep") }] },
    rail("am", [["Más viejita", "Older"], ["Más movida", "Livelier"], ["Más tranquila", "Calmer"], ["Menos conocida", "Less known"]].map(([es, en], n) => pill("am" + n, es, en, ev("ask", "+" + es, { timeoutMs: 30000 }))), 8),
    songList(x.songs, "ask"), field];
}

export const KINDS = [["songs", "Canciones", "Songs"], ["artists", "Artistas", "Artists"], ["albums", "Álbumes", "Albums"], ["playlists", "Listas", "Playlists"]];
// What to look for, chosen before or after writing: one kind alone asks YouTube once, and fills the page.
const kindChips = (st) => ({ type: "SingleChildScrollView", key: "kindS", direction: "horizontal", children: [{ type: "Chips", key: "kind", value: st.kind || "all", onChanged: "kind", options: [{ value: "all", label: "Todo", labelEn: "All" }, ...KINDS.map(([value, es, en]) => ({ value, label: es, labelEn: en }))] }] });
function resultsView(st) {
  const r = st.res, pick = st.kind || "all";
  if (r.failed) return [failed()];
  const found = KINDS.filter(([k]) => (r[k] || []).length && (pick === "all" || k === pick));
  if (!found.length) return [empty("none", "search", ["Sin resultados", "No results"], ["Prueba con otro nombre o cambia lo que buscas.", "Try another name, or look for something else."])];
  const grid = (key, type, list) => ({ type: "GridView", key, columns: { compact: 3, medium: 5, expanded: 6 }, gap: 12, children: list.map((x) => card(key, x, ev("go", openArg(type, x)))) });
  const all = { songs: (l) => songList(l.slice(0, 6), "res"), artists: (l) => people("ra", l), albums: (l) => openCards("al", "album", l), playlists: (l) => openCards("pl", "playlist", l) };
  const one = { songs: (l) => songList(l, "res"), artists: (l) => grid("ga", "artist", l), albums: (l) => grid("gl", "album", l), playlists: (l) => grid("gp", "playlist", l) };
  return found.map(([k, es, en]) => section("s-" + k, es, en, [(pick === "all" ? all : one)[k](r[k])], pick === "all" ? ["Ver todo", "See all", ev("kind", k)] : null));
}
function searchView(st, c) {
  const h = homeNow(), out = [big("st", tw("Buscar", "Search"), 34, PAPER), { type: "TextField", key: "q", kind: "search", ...label("Canción, artista o álbum", "Song, artist or album"), maxLength: 80, value: st.q || "", onChanged: "typing", onSubmitted: "search", trailingIcon: "search", onTrailingTap: "search", ...tw("Buscar", "Search", "trailingLabel") }, kindChips(st)];
  if ((st.sug || []).length) return [...out, col("sug", st.sug.map((t, n) => ({ type: "ListTile", key: "sg" + n, dense: true, title: t, leading: { type: "Icon", name: "search", color: "muted" }, onTap: ev("search", t) })))];
  if (st.res) return [...out, ...resultsView(st)];
  return [...out,
    row("lost", [{ type: "Icon", key: "lostI", name: "magic", size: 24, color: GOLD }, col("lostC", [{ type: "Text", key: "lostT", style: "p", bold: true, ...tw("¿No te acuerdas del nombre?", "Can't remember its name?") }, { type: "Text", key: "lostS", style: "caption", color: FAINT, ...tw("Escribe un pedazo de la letra o cuenta cómo suena.", "Write a piece of the lyrics or say how it sounds.") }], { flex: 1, gap: 4 })], { gap: 12, padding: 16, radius: "large", background: SOFT, onTap: ev("page", "ask") }),
    ...(h && h.genres.length ? [section("gen", "Por género", "By genre", [genreGrid(h.genres.filter((g) => !g.mood))])] : [])];
}

function mineView(st, c) {
  const liked = favs(), artists = favArtists().slice(0, 12), heard = recents(), saved = savedSongs(), m = memory(), mineLists = lists(), w = c.w - c.pad * 2;
  const knows = row("kn", [{ type: "Icon", key: "knI", name: "settings", size: 24, color: GOLD }, col("knC", [{ type: "Text", key: "knT", style: "p", bold: true, ...tw("Ajustes", "Settings") }, { type: "Text", key: "knS", style: "caption", color: FAINT, ...(c.tv ? tw("Lo que sé de ti: revísalo o bórralo", "What I know of you: see it or erase it") : tw("Lo que sé de ti y el ícono para tu celular", "What I know of you, and the icon for your phone")) }], { flex: 1, gap: 4 })], { gap: 12, padding: 16, radius: "large", background: SOFT, onTap: ev("page", "memory") });
  if (!liked.length && !artists.length && !heard.length && !saved.length && !m.made.length && !mineLists.length) return [big("mt", tw("Mi música", "My music"), 34, PAPER), newListField("ml"), empty("mineNone", "heart", ["Aquí va tu música", "Your music goes here"], ["Toca el corazón de una canción para guardarla.", "Tap the heart on a song to save it."]), knows];
  const look = LOOKS.gold;
  return [
    ...(liked.length ? [{ type: "Stack", key: "fav", h: 240, radius: "large", background: look[0], children: [...waves("favw", look, w, 240, w - 80, 80, 86, 0.9), pic("favI", liked[0].i, 160, { w: undefined, h: undefined, radius: "full", positioned: { left: w - 150, top: 10, width: 140, height: 140 } }),
      col("favC", [big("favT", tw("Favoritas", "Favorites"), 32, INK), { type: "Text", key: "favN", style: "caption", bold: true, color: INK, ...tw(liked.length === 1 ? "1 canción" : liked.length + " canciones", liked.length === 1 ? "1 song" : liked.length + " songs") }], { gap: 4, positioned: { left: 20, right: 96, bottom: 20 } }),
      iconRound("favP", 60, INK, "play", GOLD, ev("playAll", "favs"), label("Escuchar tus favoritas", "Play your favorites"), { right: 20, bottom: 20 })] }] : [big("mt", tw("Mi música", "My music"), 34, PAPER)]),
    section("pls", "Tus listas", "Your playlists", [...(mineLists.length ? [rail("r-pls", mineLists.map((l) => card("my", { id: l.id, t: l.t, a: l.songs.length + (l.songs.length === 1 ? " canción" : " canciones"), i: (l.songs[0] || {}).i }, ev("go", "mine|" + l.id + "|" + l.t))))] : []), newListField("ml")]),
    ...(saved.length ? [section("sav", "Sin conexión", "Offline", [songCards(saved, "saved")], ["Borrar", "Clear", ev("clearSaved")])] : []),
    ...(m.made.length ? [section("made", "Emisoras que guardaste", "Stations you kept", m.made.map((x, n) => { mayPlay(x.songs.slice(0, 1)); const l = LOOKS[x.look] || LOOKS.sky;
      return row("md" + n, [pic("md" + n + "I", (x.songs[0] || {}).i, 48, { radius: "full", border: { width: 4, color: l[0] } }), col("md" + n + "C", [text("md" + n + "T", x.name, "p", { bold: true }), text("md" + n + "S", x.why || " ", "caption", { color: FAINT })], { flex: 1, gap: 4 }), { type: "IconButton", key: "md" + n + "X", icon: "close", ...label("Quitar " + x.name, "Remove " + x.name), onPressed: ev("unkeep", x.id) }], { gap: 12, padding: { y: 8 }, radius: "medium", onTap: ev("station", "made:" + x.id) }); }))] : []),
    ...(liked.length ? [section("favL", "Canciones que te gustan", "Songs you like", [songList(liked.slice(0, 12), "favs")], liked.length > 12 ? ["Ver todas", "See all", ev("go", "favs||Favoritas")] : null)] : []),
    ...(artists.length ? [section("myArt", "Artistas que sigues", "Artists you follow", [people("ma", artists)])] : []),
    ...(heard.length ? [section("rec", "Escuchadas recientemente", "Recently played", [songCards(heard, "recents")], ["Borrar", "Clear", ev("clearRecents")])] : []),
    knows,
  ];
}

// What may be done with a song: the page its dots open.
function songView(st) {
  const x = st.song || {}, mine = lists(), here = st.songOf && listById(st.songOf), option = (key, icon, es, en, action) => ({ type: "ListTile", key, ...tw(es, en, "title"), leading: { type: "Icon", name: icon, color: GOLD }, onTap: action });
  return [pageHead(),
    row("sgH", [pic("sgI", x.i, 96), col("sgC", [{ type: "Text", key: "sgT", style: "h4", bold: true, maxLines: 2, text: x.t || " " }, text("sgA", x.a || " ", "p", { color: FAINT })], { flex: 1, gap: 4 })], { gap: 16 }),
    col("sgO", [
      option("sgF", "heart", favs().some((y) => y.id === x.id) ? "Quitar de favoritas" : "Guardar en favoritas", favs().some((y) => y.id === x.id) ? "Remove from favorites" : "Add to favorites", ev("songFav")),
      option("sgR", "music", "Escuchar parecidas", "Play songs like it", ev("songRadio")),
      ...(x.p ? [option("sgP", "person", "Ir a " + (x.m || x.a), "Go to " + (x.m || x.a), ev("go", "artist|" + x.p + "|" + (x.m || x.a)))] : []),
      option("sgL", "remove", "Menos de esto", "Less of this", ev("songLess")),
      ...(here ? [option("sgX", "delete", "Quitar de «" + here.t + "»", "Remove from «" + here.t + "»", ev("songOut"))] : []),
    ], { gap: 4 }),
    section("sgS", "Agregar a una lista", "Add to a playlist", [
      ...mine.slice(0, 30).map((l, n) => ({ type: "ListTile", key: "sl" + n, title: l.t, subtitle: l.songs.length + (l.songs.length === 1 ? " canción" : " canciones"), subtitleEn: l.songs.length + (l.songs.length === 1 ? " song" : " songs"), leading: { type: "Icon", name: l.songs.some((y) => y.id === x.id) ? "check" : "add", color: GOLD }, onTap: ev("addTo", l.id) })),
      newListField("sn")])];
}
const newListField = (key) => ({ type: "TextField", key, ...label("Nombre de la lista nueva", "Name of the new playlist"), maxLength: 60, value: "", onSubmitted: "newList", trailingIcon: "add", onTrailingTap: "newList", ...tw("Crear", "Create", "trailingLabel") });

function memoryView(st, c) {
  const m = memory(), all = facts(m), heard = plays(m), hours = Array.from({ length: 24 }, (_, h) => heard.filter((x) => new Date(x.at * 1000).getHours() === h).length), most = Math.max(...hours), sizes = [16, 24, 32, 40, 48, 64, 80, 96];
  const partColor = (h) => (h >= 5 && h < 12 ? LOOKS.sun[0] : h >= 12 && h < 19 ? "#7C70FF" : "#E04BC9");
  return [pageHead("Ajustes", "Settings"),
    ...(c.tv ? [] : [row("pinRow", [{ type: "Icon", key: "prI", name: "add", size: 24, color: GOLD }, col("prC", [{ type: "Text", key: "prT", style: "p", bold: true, ...tw("Poner el ícono de Music en el celular", "Put Music's icon on the phone") }, { type: "Text", key: "prS", style: "caption", color: FAINT, ...tw("¿No pasó nada? Algunos celulares piden darle a Kino el permiso de accesos directos.", "Nothing happened? Some phones need you to give Kino the shortcuts permission.") }], { flex: 1, gap: 4 })], { gap: 12, padding: 16, radius: "large", background: SOFT, onTap: ADD_ICON })]),
    section("ms0", "Lo que sé de ti", "What I know of you", [{ type: "Text", key: "ms", style: "p", color: FAINT, ...tw("Está guardado en este aparato. La IA solo ve los artistas que más oyes y lo que no quieres, y solo cuando le pides algo.", "It is kept on this device. The AI only sees the artists you hear most and what you do not want, and only when you ask it for something.") }]),
    ...(heard.length >= 5 ? [section("mh", "A qué horas oyes música", "When you hear music", [{ type: "Row", key: "mhR", crossAxisAlignment: "end", gap: 4, children: hours.map((n, h) => ({ type: "Column", key: "h" + h, flex: 1, h: n ? sizes[Math.round((n / most) * 7)] : 16, radius: "small", background: n ? partColor(h) : SOFT, children: [{ type: "Spacer", key: "hx" + h }] })) }, { type: "Row", key: "mhL", mainAxisAlignment: "spaceBetween", children: ["0:00", "6:00", "12:00", "18:00", "23:00"].map((t, n) => text("hl" + n, t, "caption", { color: FAINT })) }])] : []),
    section("mf", "Lo que aprendí", "What I learned", all.length ? all.map((f, n) => row("mf" + n, [col("mfc" + n, [{ type: "Text", key: "mft" + n, style: "p", bold: true, maxLines: 2, ...tw(f.es, f.en) }, { type: "Text", key: "mfw" + n, style: "caption", color: FAINT, ...tw(f.why[0], f.why[1]) }], { flex: 1, gap: 4 }), { type: "IconButton", key: "mfx" + n, icon: "close", ...label("Olvidar: " + f.es, "Forget: " + f.en), onPressed: ev("forget", f.key) }], { gap: 8, padding: { y: 8 } }))
      : [{ type: "Text", key: "mfn", style: "p", color: FAINT, ...tw("Todavía nada. Escucha unas canciones y vuelve.", "Nothing yet. Hear a few songs and come back.") }]),
    section("mt2", "Enséñame algo", "Teach me something", [{ type: "TextField", key: "tq", ...label("No me pongas canciones en vivo", "Do not play live versions"), maxLength: 120, value: "", onSubmitted: ev("teach", undefined, { timeoutMs: 28000 }), trailingIcon: "add", onTrailingTap: ev("teach", undefined, { timeoutMs: 28000 }), ...tw("Enseñar", "Teach", "trailingLabel") }]),
    { type: "TextButton", key: "mz", ...label("Borrar todo lo que sé", "Erase all I know"), confirm: "¿Borrar todo lo que aprendí de ti? Tus favoritas se quedan.", confirmEn: "Erase all I learned of you? Your favorites stay.", onPressed: ev("forgetAll") },
  ];
}

function detailView(st, c) {
  const d = st.detail, w = c.w - c.pad * 2;
  if (d.failed) return [pageHead(), failed()];
  const kind = { artist: ["Artista", "Artist"], album: ["Álbum", "Album"], playlist: ["Playlist", "Playlist"], genre: ["Para este rato", "For this moment"], top: ["Lo más escuchado", "Most played"], mine: ["Tu lista", "Your playlist"], favs: ["Tu música", "Your music"] }[d.type];
  const look = LOOKS[["sky", "rose", "leaf", "sun"][d.t.charCodeAt(0) % 4]], liked = favArtists().some((x) => x.id === d.id);
  return [
    { type: "Stack", key: "dH", h: 240, radius: "large", background: look[0], children: [...waves("dw", look, w, 240, w - 80, 76, 82, 0.9), ...(d.i || d.songs[0] ? [pic("dI", d.i || d.songs[0].i, 160, { w: undefined, h: undefined, radius: "full", positioned: { left: w - 146, top: 10, width: 132, height: 132 } })] : []),
      iconRound("back", 48, look[0] + "00", "arrow_back", look[3], ev("back"), label("Volver", "Back"), { left: 4, top: 4 }),
      col("dC", [{ type: "Text", key: "dK", style: "caption", bold: true, color: look[3], ...tw(kind[0], kind[1]) }, big("dT", { text: d.t }, d.t.length > 22 ? 22 : 28, look[3], { maxLines: 2 }), ...(d.a ? [text("dA", d.a, "caption", { color: look[3] })] : [])], { gap: 4, positioned: { left: 20, right: 92, bottom: 18 } }),
      ...(d.songs.length ? [iconRound("dP", 60, look[3], "play", look[0], ev("playAll", "detail"), label("Escuchar", "Play"), { right: 20, bottom: 18 })] : [])] },
    { type: "Row", key: "dB", gap: 8, children: [...(d.songs.length ? [{ type: "Button", variant: "secondary", key: "dS", icon: "sync", ...label("Aleatorio", "Shuffle"), onPressed: ev("shuffle", "detail") }] : []), ...(d.type === "artist" ? [{ type: "Button", variant: "secondary", key: "dF", icon: liked ? "check" : "heart", ...(liked ? label("Lo sigues", "Following") : label("Seguir", "Follow")), onPressed: ev("favArtist") }] : []), ...(d.type === "playlist" || d.type === "album" ? [{ type: "Button", variant: "secondary", key: "dC2", icon: "add", ...label("Copiar a mis listas", "Copy to my playlists"), onPressed: ev("copyList") }] : []), ...(d.type === "mine" ? [{ type: "Button", variant: "secondary", key: "dD", icon: "delete", ...label("Borrar lista", "Delete playlist"), confirm: "¿Borrar «" + d.t + "»?", confirmEn: "Delete «" + d.t + "»?", onPressed: ev("dropList") }] : [])] },
    ...(d.songs.length ? [section("dSongs", d.type === "artist" ? "Canciones populares" : "Canciones", d.type === "artist" ? "Popular songs" : "Songs", [songList(d.songs, "detail", d.type === "top")], d.type === "artist" && d.more && !d.all ? ["Ver todas", "See all", ev("allSongs")] : null)]
      : (d.playlists || []).length ? [] : [empty("dNone", "music", ["No hay canciones aquí", "No songs here"], d.type === "mine" ? ["Toca los tres puntos de una canción para agregarla.", "Tap the three dots of a song to add it."] : ["Vuelve más tarde.", "Check back later."])]),
    ...((d.albums || []).length ? [section("dAlb", "Álbumes y sencillos", "Albums and singles", [openCards("da", "album", d.albums)])] : []),
    ...((d.playlists || []).length ? [section("dPl", "Playlists", "Playlists", [openCards("dp", "playlist", d.playlists)])] : []),
    ...((d.similar || []).length ? [section("dSim", "Artistas similares", "Similar artists", [people("ds", d.similar)])] : []),
  ];
}

const TABS = [["home", "home", "Emisoras", "Stations"], ["search", "search", "Buscar", "Search"], ["mine", "heart", "Mi música", "My music"]];
// The phone's menu is drawn here, not by Kino's bar: a pill that floats over the page, the section on show open with its name. The
// bottom inset counts Kino's small player too, so the pill goes up while something plays.
const menu = (tab, under) => row("menu", [row("pill", TABS.map(([id, icon, es, en]) => id === tab
  ? row("tab-" + id, [{ type: "Icon", key: "ti-" + id, name: icon, size: 24, color: INK }, { type: "Text", key: "tt-" + id, style: "p", bold: true, maxLines: 1, color: INK, ...tw(es, en) }], { gap: 8, padding: { x: 16 }, h: 40, radius: "full", background: GOLD, onTap: ev("tab", id) })
  : iconRound("tab-" + id, 40, SOFT + "00", icon, PAPER, ev("tab", id), label(es, en))), { gap: 12, padding: 4, radius: "full", background: "#3A2780", border: { width: 1, color: "#5B45B0" } })], { mainAxisAlignment: "center", positioned: { left: 0, right: 0, bottom: under > 80 ? under - 4 : under + 8 } });
export async function screen(ctx) {
  const st = { ...((ctx && ctx.state) || {}) }, size = (ctx && ctx.size) || {}, insets = (ctx && ctx.insets) || {}, tv = !!ctx && ctx.device === "tv";
  const c = { tv, w: size.width || (tv ? 960 : 390), top: insets.top || 0, pad: tv ? 48 : 16, claudia: !!(ctx && ctx.installed && ctx.installed[AI]) };
  if (st.detail && st.detail.type === "mine") { const l = listById(st.detail.id); st.detail = l ? { ...st.detail, t: l.t, songs: l.songs.slice(0, 50) } : null; } // it may have changed since it was opened
  const tab = st.tab || "home", d = st.page === "song" ? null : st.detail, first = !d && !st.page && tab === "home" && isNew() && !st.skipped, home = !d && !st.page && !first && tab === "home" ? homeView(st, c) : null;
  const body = first ? firstView(st, tv) : home ? home.body : d ? detailView(st, c) : st.page === "ask" ? askView(st, c) : st.page === "memory" ? memoryView(st, c) : st.page === "song" ? songView(st) : tab === "search" ? searchView(st, c) : mineView(st, c);
  const inner = d || st.page || tab !== "home", waiting = (home && !st.failed && (partLeft() || unread())) || (first && (st.picked || []).some((x) => !x.seen));
  return { type: "Scaffold", immersive: true, lifecycle: { show: "shown" }, // back from the player: what was heard changes the page
    ...(waiting ? { every: { ms: 1500, event: "tick" } } : {}), ...(inner ? { onBack: "back" } : {}),
    ...(first || !tv ? {} : { bottomNavigationBar: { type: "NavigationBar", key: "tabs", value: tab, onChanged: "tab", items: TABS.map(([key, icon, es, en]) => ({ key, icon, label: es, labelEn: en })) } }),
    body: { type: "Stack", key: "all", flex: 1, background: INK, children: [{ positioned: FILL, type: "SingleChildScrollView", key: "body-" + (first ? "first" : d ? d.type + "-" + (d.id || d.t).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60) : st.page || tab), flex: 1, gap: 0, crossAxisAlignment: "stretch", background: INK, children: [
      ...playableCards(),
      ...(!tv && (st.pin || !kino.storage.get("pinAsked")) ? [pinPopup()] : []), // Kino opens only what is already drawn: it is there until it was shown
      ...(home ? home.head : []),
      col("in", body, { gap: st.page === "ask" ? 16 : 32, padding: { x: c.pad, top: home && home.head.length ? 24 : 0, bottom: 48 }, ...(home && home.head.length ? {} : { margin: { top: c.top > 24 ? 48 : 24 } }) }), ...(tv ? [] : [{ type: "Spacer", key: "under", h: (insets.bottom || 0) > 80 ? 200 : 120 }])] }, ...(first ? [firstBar(st, insets.bottom || 0, c.pad)] : tv ? [] : [menu(tab, insets.bottom || 0)])] } };
}
