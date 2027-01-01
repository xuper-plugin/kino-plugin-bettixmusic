// The stations of the dial, made on the device from what was heard and what was found like it. Each says its true reason.
import { similar } from "./discover.js";
import { artistOf, memory, partOf, plays, tally, welcome } from "./memory.js";
import { homeNow } from "./music.js";
import { savedSongs } from "./offline.js";

const DAY = 86400, LENGTH = 30;
// The same order all day, another one tomorrow.
function mixed(list, salt) {
  let seed = 7;
  for (const c of new Date().toDateString() + salt) seed = (seed * 31 + c.charCodeAt(0)) % 2147483647;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  return list.map((x) => [next(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
const once = (list) => [...new Map(list.map((x) => [x.id, x])).values()];
// Known and new by turns: two they know, one they do not.
function woven(known, fresh) {
  const out = [], a = [...known], b = [...fresh];
  while (out.length < LENGTH && (a.length || b.length)) out.push(...a.splice(0, 2), ...b.splice(0, 1));
  return once(out).slice(0, LENGTH);
}
const both = (names, and) => names.length > 1 ? names[0] + and + names[1] : names[0];

/** [{ id, name: [es, en], why: [es, en], look (a colour of the dial), cover, songs }], at most six. */
export function stations() {
  const m = memory(), all = plays(m), now = Math.floor(Date.now() / 1000), fresh = similar(m), out = [];
  const add = (id, look, name, why, songs, min = 5) => { const list = once(songs).filter((x) => welcome(x, m)); if (list.length >= min) out.push({ id, look, name, why, songs: list.slice(0, 50), cover: (list[0] || {}).i || "" }); };
  const used = [];
  const around = (names) => [all.filter((x) => names.includes(artistOf(x))), fresh.filter((x) => names.includes(x.from) || names.includes(artistOf(x)))];

  const part = partOf(now), here = tally(all.filter((x) => partOf(x.at) === part)).filter((x) => x[1] >= 2).slice(0, 2).map((x) => x[0]);
  if (here.length) {
    const [known, found] = around(here);
    add("day", ["sun", "sky", "rose"][part], [["Para arrancar la mañana", "To start the morning"], ["Para la tarde", "For the afternoon"], ["Para la noche", "For the night"]][part],
      [["En las mañanas pones a ", "En las tardes pones a ", "En las noches pones a "][part] + both(here, " y a ") + ".", ["In the morning you play ", "In the afternoon you play ", "At night you play "][part] + both(here, " and ") + "."], woven(mixed(known, "day"), found));
    used.push(...here);
  }
  for (const [artist, times] of tally(all.filter((x) => x.at > now - 14 * DAY)).filter((x) => !used.includes(x[0]) && x[1] >= 2).slice(0, 1)) {
    const [known, found] = around([artist]);
    add("artist", "rose", [artist + " y los suyos", artist + " and company"], ["Volviste " + times + " veces a " + artist + " estos días.", "You went back to " + artist + " " + times + " times lately."], woven(mixed(known, "artist"), found));
  }
  for (const x of m.made.slice(0, 3)) add("made:" + x.id, x.look || "sky", [x.name, x.name], [x.why, x.why], x.songs, 1);
  add("new", "leaf", ["Casi seguro te gusta", "You will likely like it"], all.length ? ["Nada de esto lo has puesto. Se parece a lo que oyes.", "You have played none of these. They are like what you hear."] : ["Para empezar, por los artistas que elegiste.", "To begin with, from the artists you picked."], mixed(fresh.slice(0, 40), "new"));
  const last = new Map(all.map((x) => [x.id, x.at])), times = new Map(tally(all, (x) => x.id));
  add("left", "sun", ["Lo que dejaste de poner", "What you stopped playing"], ["Hace semanas que no suena nada de esto.", "None of this has played for weeks."], mixed(all.filter((x) => times.get(x.id) >= 2 && last.get(x.id) < now - 21 * DAY), "left"));
  const home = homeNow();
  if (home) add("top", "sky", ["Lo que suena aquí", "What plays here"], [home.hero.s + ".", home.hero.s + "."], home.songs);
  add("saved", "paper", ["Sin conexión", "Offline"], [savedSongs().length + " canciones guardadas. Suenan aunque no haya señal.", savedSongs().length + " songs saved. They play with no signal."], savedSongs(), 1);
  return out.slice(0, 6);
}
/** «Mezclas para ti»: one for each of the artists heard most, and what may be liked. Made like the stations. */
export function mixes() {
  const m = memory(), all = plays(m), fresh = similar(m), looks = ["leaf", "gold", "sky", "rose", "sun"];
  const mine = tally(all).filter((x) => x[1] >= 2).slice(0, 8).map(([artist]) => ({ artist, songs: woven(mixed(all.filter((x) => artistOf(x) === artist), artist), fresh.filter((x) => x.from === artist || artistOf(x) === artist)).filter((x) => welcome(x, m)) })).filter((x) => x.songs.length >= 6).slice(0, 5);
  return mine.map((x, n) => ({ id: x.artist, look: looks[n % looks.length], name: ["Mezcla de " + x.artist, x.artist + " mix"], why: [x.songs.length + " canciones: las que oyes y otras parecidas", x.songs.length + " songs: the ones you hear and others like them"], cover: x.songs[0].i, songs: x.songs }));
}
export const stationOf = (id) => stations().find((x) => x.id === id);
