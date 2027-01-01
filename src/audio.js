// The audio of a song: YouTube's player asked as a guest, for plain addresses. Based on JuandreXter/kino-plugin-ytmusic (Apache-2.0).
import { findAll, locale, yt } from "./youtube.js";

const PAUSE_MS = 10 * 60 * 1000;
// Clients that answer with addresses that play as they are. The second one gives an HLS list.
const CLIENTS = [
  { id: "101", ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
    client: { clientName: "VISIONOS", clientVersion: "1.02", deviceMake: "Apple", deviceModel: "RealityDevice17,1", osName: "visionOS", osVersion: "26.5.23O471" } },
  { id: "5", ua: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
    client: { clientName: "IOS", clientVersion: "20.10.4", deviceMake: "Apple", deviceModel: "iPhone16,2", osName: "iPhone", osVersion: "18.3.2.22D82" } },
];

// The visitor id a phone would carry; without it the player sees a robot sooner.
async function visitor() {
  const saved = kino.storage.get("visitor");
  if (saved) return saved;
  try {
    const v = String(findAll(await yt("visitor_id", {}), "visitorData")[0] || "");
    if (v) kino.storage.set("visitor", v, { ttlMs: 6 * 3600 * 1000 });
    return v;
  } catch (e) { kino.log("visitor:", e.code || "error"); return ""; }
}

async function ask(c, id, visitorData) {
  const r = await kino.fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": c.ua, "X-YouTube-Client-Name": c.id, "X-YouTube-Client-Version": c.client.clientVersion, Origin: "https://www.youtube.com",
      ...(visitorData ? { "X-Goog-Visitor-Id": visitorData } : {}) },
    body: { json: { videoId: id, context: { client: { ...c.client, ...locale(), ...(visitorData ? { visitorData } : {}) } }, contentCheckOk: true, racyCheckOk: true } },
    cookies: false,
    timeoutMs: 12000,
  });
  if (!r.ok) throw kino.error(r.status === 429 ? "rate_limited" : "unavailable", "player " + r.status);
  return r.json();
}

// Opus first: the AAC one is the first YouTube cuts. `isDrc` is a copy with its loudness changed.
const formatsOf = (d) => (d.streamingData?.adaptiveFormats || []).filter((f) => f.url && /^audio\//.test(f.mimeType || "") && !f.isDrc && (!f.audioTrack || f.audioTrack.audioIsDefault) && !/[?&]sabr=1(&|$)/.test(f.url))
  .sort((a, b) => /opus/.test(b.mimeType) - /opus/.test(a.mimeType) || (b.bitrate || 0) - (a.bitrate || 0));

// The last byte tells whether the whole song can be read: YouTube cuts an address it does not trust after the first megabyte.
async function whole(f, ua) {
  const end = Number(f.contentLength) - 1;
  if (!(end > 0)) return true;
  try { return (await kino.fetch(f.url, { headers: { "User-Agent": ua, Range: `bytes=${end - 1}-${end}` }, cookies: false, timeoutMs: 8000 })).status === 206; } catch (e) { return false; }
}

async function alive(stream) {
  try { return (await kino.fetch(stream.url, { headers: { ...stream.headers, Range: "bytes=0-1" }, cookies: false, timeoutMs: 5000 })).status === 206; } catch (e) { return false; }
}

const SORRY = "YouTube no entregó esta canción por ahora. Prueba de nuevo en unos minutos.";
const WEB_COPY = (id) => ({ label: "Navegador", ref: "web:" + id });

function direct(id, c, formats, seconds) {
  // No Range of ours: the player adds its own to jump ahead, and two of them get a 416.
  const copy = (f) => ({ url: f.url, mime: f.mimeType.split(";")[0], headers: { "User-Agent": c.ua }, label: `${/opus/.test(f.mimeType) ? "Opus" : "AAC"} ${Math.round((f.bitrate || 0) / 1000)} kbps` });
  const ms = Number(formats[0].approxDurationMs);
  return { ...copy(formats[0]), ...(ms > 0 ? { durationMs: Math.round(ms) } : {}), expiresInSeconds: seconds, alternatives: [...formats.slice(1, 3).map(copy), WEB_COPY(id)] };
}

// The last songs played, so going back to one asks nothing. Kept short: kino.storage holds 256 KB, the favourites included.
const MAX_KEPT = 12;
const keptStreams = () => { try { return JSON.parse(kino.storage.get("streams") || "[]").filter((x) => x.until > Date.now() + 120000); } catch (e) { return []; } };
const keep = (list) => { try { kino.storage.set("streams", JSON.stringify(list.slice(0, MAX_KEPT))); } catch (e) { kino.log("streams not kept"); } };

// The lighter copy that is kept to be heard without internet: the smallest one that still sounds well.
const lightOf = (formats) => formats.filter((f) => /opus/.test(f.mimeType) && f.bitrate >= 60000).pop() || formats[formats.length - 1];

/** What the player gives for a song, kept while its addresses live: { stream, light, ua }, or { hls } and nothing to keep. */
async function fromPlayer(id, retry) {
  const others = keptStreams().filter((x) => x.id !== id), had = retry ? null : keptStreams().find((x) => x.id === id);
  if (had) return { ...had, kept: true };
  const visitorData = await visitor();
  let why = "paused";
  for (const c of CLIENTS) {
    const name = c.client.clientName, paused = "paused:" + name;
    if (kino.storage.get(paused)) continue;
    let d;
    try { d = await ask(c, id, visitorData); } catch (e) { why = e.code || "error"; kino.log("player", name, why); if (why === "rate_limited") break; continue; }
    const status = d.playabilityStatus || {};
    if (status.status === "LOGIN_REQUIRED") { // «no eres un bot»: insisting makes it last longer
      why = "blocked"; kino.log("player", name, "blocked"); kino.storage.set(paused, "1", { ttlMs: PAUSE_MS }); continue;
    }
    if (status.status !== "OK") {
      const reason = String(status.reason || "").replace(/\.$/, "").slice(0, 120);
      throw kino.error("not_found", "player " + status.status, { userMessage: "Esta canción no se puede reproducir" + (reason ? " (" + reason + ")." : ".") });
    }
    const seconds = Math.max(60, Math.min(86400, (Number(d.streamingData?.expiresInSeconds) || 3600) - 300)), hls = d.streamingData?.hlsManifestUrl;
    const formats = formatsOf(d);
    for (const f of formats.slice(0, 3)) {
      if (!(await whole(f, c.ua))) { kino.log("player", name, "itag", f.itag, "cut"); continue; }
      const light = lightOf(formats), until = Date.now() + seconds * 1000;
      const found = { id, until, stream: direct(id, c, [f, ...formats.filter((x) => x !== f)], seconds), light: { url: light.url, size: Number(light.contentLength), mime: light.mimeType.split(";")[0], ua: c.ua } };
      keep([found, ...others]);
      return found;
    }
    if (hls) return { stream: { url: hls, mime: "application/vnd.apple.mpegurl", headers: { "User-Agent": c.ua }, expiresInSeconds: seconds, alternatives: [WEB_COPY(id)] } };
    why = "no audio";
  }
  throw kino.error("unavailable", "player " + why, { userMessage: SORRY });
}

/** The stream of a song. [retry]: Kino asks again because the address it had was refused. [saved]: the song is on the device too. */
export async function streamOf(id, retry, saved) {
  try {
    const { stream, until, kept } = await fromPlayer(id, retry);
    // An address kept from before says nothing of the internet now: with a copy on the device, it is asked first.
    if (kept && saved && !(await alive(stream))) throw kino.error("unavailable", "no internet");
    return kept ? { ...stream, expiresInSeconds: Math.round((until - Date.now()) / 1000) } : stream;
  } catch (e) {
    kino.log("player:", e.message);
    if (saved || e.code === "not_found") throw e;
    return fromBrowser(id, e.message);
  }
}

/** The light copy of a song to save ({ url, size, mime, ua }), or null. Never opens the hidden page: that is for a song someone waits for. */
export async function songCopy(id) {
  const { light } = await fromPlayer(id);
  return light && light.size > 0 ? light : null;
}

/** The last way: Kino's hidden page opens the song on YouTube Music and keeps the address its player asks for (never an advert's). */
export async function fromBrowser(id, why) {
  const sorry = (code) => kino.error("unavailable", "browser " + code + (why ? ", " + why : ""), { userMessage: SORRY });
  if (!kino.browser || typeof kino.browser.capture !== "function") throw sorry("missing");
  let page;
  try { page = await kino.browser.capture("https://music.youtube.com/watch?v=" + id, { match: "^(?!.*[?&]ctier=)(?!.*[?&]sabr=1(?:&|$)).*videoplayback", timeoutMs: 18000 }); } catch (e) { throw sorry(e.code || "error"); }
  const query = (u, k) => { const m = new RegExp("[?&]" + k + "=([^&]*)").exec(u); return m ? decodeURIComponent(m[1]) : ""; };
  const m = (page.media || []).find((x) => /^audio\//.test(query(x.url, "mime")) && !query(x.url, "ctier"));
  if (!m) throw sorry("no audio");
  // The page reads in pieces (range, rn, rbuf) inside its own wrapping (ump, srfvp): without them the address is the whole song.
  const url = m.url.replace(/&(range|rn|rbuf|ump|srfvp)=[^&]*/g, "");
  const left = Number(query(url, "expire")) - Date.now() / 1000 - 300;
  return { url, mime: query(url, "mime"), headers: m.headers || {}, label: "YouTube Music", ...(left > 60 ? { expiresInSeconds: Math.min(86400, Math.round(left)) } : {}) };
}
