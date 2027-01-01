// YouTube Music's own web API, asked as a guest, and how its answers are read. They are searched by name, not by path, so a shelf
// that moves is still found. Based on JuandreXter/kino-plugin-ytmusic (Apache-2.0).
const ORIGIN = "https://music.youtube.com";
const WEB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export function locale() {
  const [lang, region] = String(kino.lang || "es-CO").split(/[-_]/);
  return { hl: lang.toLowerCase(), gl: /^[A-Za-z]{2}$/.test(region || "") ? region.toUpperCase() : "US" };
}

// The web client's version is a date: the one of two days ago always exists.
function clientVersion() {
  return "1." + new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10).replace(/-/g, "") + ".01.00";
}

export async function yt(endpoint, body) {
  const r = await kino.fetch(`${ORIGIN}/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": WEB_UA, Accept: "*/*", Origin: ORIGIN, Referer: ORIGIN + "/", "X-Origin": ORIGIN },
    body: { json: { context: { client: { clientName: "WEB_REMIX", clientVersion: clientVersion(), ...locale() }, user: {} }, ...body } },
    timeoutMs: 12000,
  });
  if (r.status === 429) throw kino.error("rate_limited", `youtubei ${endpoint} 429`, { userMessage: "YouTube pide una pausa. Prueba de nuevo en unos minutos." });
  if (!r.ok) throw kino.error("unavailable", `youtubei ${endpoint} ${r.status}`);
  return r.json();
}

/** Every value under [key], in the order of the page. */
export function findAll(root, key, out = []) {
  if (!root || typeof root !== "object") return out;
  for (const k of Object.keys(root)) {
    if (k === key) out.push(root[k]);
    else findAll(root[k], key, out);
  }
  return out;
}

export const txt = (t) => ((t && (t.simpleText || (t.runs || []).map((r) => r.text).join(""))) || "").trim();
const pageType = (nav) => nav?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || "";

export function clock(s) {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(String(s || "").trim());
  return m ? (Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3]) : 0;
}

export function picture(renderer) {
  const all = renderer?.musicThumbnailRenderer?.thumbnail?.thumbnails || renderer?.thumbnails || [];
  const url = all.length ? String(all[all.length - 1].url) : "";
  return url.startsWith("//") ? "https:" + url : url;
}

const TYPES = { ARTIST: "artist", LIBRARY_ARTIST: "artist", ALBUM: "album", PLAYLIST: "playlist" };
const typeOf = (nav) => TYPES[pageType(nav).replace("MUSIC_PAGE_TYPE_", "")];

// The artist a song is filed under: the first one its line links to, { m: name, p: page }.
function firstArtist(runs) {
  const run = runs.find((r) => /_ARTIST$/.test(pageType(r.navigationEndpoint)));
  return run ? { m: run.text, p: run.navigationEndpoint.browseEndpoint.browseId } : {};
}

// The line under a name, without the kind it starts with: "Álbum • KAROL G • 2026" gives "KAROL G · 2026".
const facts = (runs, skipFirst) => txt({ runs }).split(" • ").slice(skipFirst ? 1 : 0).join(" · ");

/** A row of a list: a song, or the artist, album or playlist it opens. Null for anything else, or a song that is not available. */
function fromRow(r) {
  if (r.musicItemRendererDisplayPolicy === "MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT") return null;
  const cols = (r.flexColumns || []).map((c) => c.musicResponsiveListItemFlexColumnRenderer?.text);
  const t = txt(cols[0]), runs = cols[1]?.runs || [], i = picture(r.thumbnail), type = typeOf(r.navigationEndpoint);
  if (!t) return null;
  // A search says "Artista • 274 M usuarios" or "Álbum • KAROL G • 2026"; a playlist has no kind before its owner.
  if (type) return { type, id: r.navigationEndpoint.browseEndpoint.browseId, t, a: facts(runs, type !== "playlist" && txt({ runs }).includes(" • ")), i };
  const play = r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint;
  const id = r.playlistItemData?.videoId || play?.videoId;
  const fixed = txt(r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text);
  return id ? { type: "song", id, t, a: txt({ runs }).split(" • ")[0], ...firstArtist(runs), i, d: clock(fixed) || clock(runs.length ? runs[runs.length - 1].text : "") } : null;
}

/** A tile of a shelf: an album, a playlist or an artist (its videos are left out: the same songs come as rows). */
function fromTile(r) {
  const type = typeOf(r.navigationEndpoint), runs = r.subtitle?.runs || [];
  return type ? { type, id: r.navigationEndpoint.browseEndpoint.browseId, t: txt(r.title), a: facts(runs, type !== "artist" && txt({ runs }).includes(" • ")), i: picture(r.thumbnailRenderer) } : null;
}

/** What a piece of an answer lists, once each, in order. */
export function itemsOf(root) {
  const out = new Map();
  (function walk(n) {
    if (!n || typeof n !== "object") return;
    for (const k of Object.keys(n)) {
      const x = k === "musicResponsiveListItemRenderer" ? fromRow(n[k]) : k === "musicTwoRowItemRenderer" ? fromTile(n[k]) : undefined;
      if (x === undefined) walk(n[k]);
      else if (x && x.t && !out.has(x.type + x.id)) out.set(x.type + x.id, x);
    }
  })(root);
  return [...out.values()];
}
export const only = (root, type) => itemsOf(root).filter((x) => x.type === type);

/** The main list of a page, without the suggestions some carry below it. */
export const mainList = (data) => ["musicPlaylistShelfRenderer", "musicShelfRenderer"].map((k) => findAll(data, k)[0]).find(Boolean) || data;

/** The songs of a radio. YouTube pairs a song with its video: the audio half stays, once. */
export function radioOf(data) {
  const out = new Map();
  for (const panel of findAll(data, "playlistPanelRenderer")) {
    for (const entry of panel.contents || []) {
      const pair = entry.playlistPanelVideoWrapperRenderer;
      const halves = (pair ? [pair.primaryRenderer, ...(pair.counterpart || []).map((c) => c.counterpartRenderer)] : [entry]).map((x) => x?.playlistPanelVideoRenderer).filter(Boolean);
      const r = halves.find((h) => findAll(h, "musicVideoType")[0] === "MUSIC_VIDEO_TYPE_ATV") || halves[0];
      if (r && r.videoId && !r.unplayableText) out.set(r.videoId, { id: r.videoId, t: txt(r.title), a: txt(r.longBylineText).split(" • ")[0], ...firstArtist(r.longBylineText?.runs || []), i: picture(r.thumbnail), d: clock(txt(r.lengthText)) });
    }
  }
  return [...out.values()];
}
