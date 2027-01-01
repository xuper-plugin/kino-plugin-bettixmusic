// A text in both languages, an event, a label: the small change of every screen.
export const tw = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
export const label = (es, en) => tw(es, en, "labelText");
export const ev = (event, arg, extra) => ({ event, ...(arg !== undefined ? { arg: String(arg) } : {}), ...extra });
