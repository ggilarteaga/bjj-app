// The rules of the card editor: a working copy of one card, saved whole or not at all. No screens here.
// Lines that are new have an ID that starts with "n" until they are saved.
import { mem, batch, setMeta, getMeta } from './store.js';
import * as M from './model.js';

const FIELDS = ['type', 'name', 'tag', 'kind', 'target', 'side1', 'side2', 'from', 'fromSide', 'to', 'toSide', 'notes'];
const pick = (c) => Object.fromEntries(FIELDS.map((f) => [f, c[f] ?? (/^(from|to)/.test(f) ? null : '')]));
export const slotOf = (x) => `${x.side}|${x.variation || ''}`;
export const tempId = (e) => `n${(e.n = (e.n || 0) + 1)}`;
const isTemp = (id) => id.startsWith('n');

const blank = () => ({ id: null, copyOf: null, ends: {}, variations: [], details: [], steps: [], videos: [], moved: {}, kept: null, side: 1, variation: null, editing: null, changed: false, n: 0 });
export function newEdit(name = '') {
  return { ...blank(), card: { ...pick({}), name, tag: getMeta('lastTag') || 'Gi' }, orig: {}, changed: true };
}
export function openEdit(id) {
  const c = mem.cards.get(M.resolve(id));
  const e = { ...blank(), id: c.id, card: pick(c), orig: pick(c), variations: M.variationsOf(c.id).map(({ id: v, name }) => ({ id: v, name })) };
  const line = (x) => ({ id: x.id, side: x.side, variation: x.variation || null, text: x.text, key: !!x.key, own: !!x.own, entryId: x.entryId || null, placed: !!x.placed, catalogLine: x.catalogLine || null, was: x.text, wasKey: !!x.key });
  const slots = e.variations.length ? e.variations.map((v) => v.id) : [null];
  [1, 2].forEach((side) => {
    slots.forEach((v) => { e.details.push(...M.detailsOf(c.id, side, v).map(line)); e.steps.push(...M.stepsOf(c.id, side, v).map(line)); });
    [null, ...e.variations.map((v) => v.id)].forEach((v) => {
      const x = [...mem.videos.values()].filter((y) => y.cardId === c.id && !y.deleted && y.side === side && (y.variation || null) === v).sort((a, b) => a.order - b.order)[0];
      if (x) e.videos.push({ id: x.id, side, variation: v, link: x.link, creator: x.creator || '' });
    });
  });
  // Each variation has its own video. One that belonged to the whole card (as in the catalog) goes to every variation without one.
  if (e.variations.length) [1, 2].forEach((side) => {
    const whole = videoAt(e, side, null);
    if (!whole?.link) return;
    e.variations.filter((v) => !videoAt(e, side, v.id)?.link).forEach((v) => e.videos.push({ id: tempId(e), side, variation: v.id, link: whole.link, creator: whole.creator }));
    whole.link = '';
  });
  e.variation = M.defaultVariation(c.id);
  return e;
}
const mineNow = (x) => x.own || (x.was !== undefined && x.text.trim() !== x.was);
// The same lines again, with new IDs.
function copyLines(e, list, change) {
  return list.filter((x) => !x.deleted && x.text.trim()).map((x) => ({ ...x, own: !x.entryId && mineNow(x), was: undefined, wasKey: undefined, id: tempId(e), ...change(x) }));
}
export function duplicate(id) {
  const e = openEdit(id), vars = new Map([[null, null]]);
  e.variations = e.variations.map((v) => { const n = tempId(e); vars.set(v.id, n); return { id: n, name: v.name }; });
  const change = (x) => ({ variation: vars.get(x.variation) });
  e.details = copyLines(e, e.details, change);
  e.steps = copyLines(e, e.steps, change);
  e.videos = e.videos.map((v) => ({ ...v, id: tempId(e), ...change(v) }));
  return Object.assign(e, { id: null, copyOf: id, orig: {}, variation: vars.get(e.variation), changed: true, card: { ...e.card, name: `${e.card.name} COPY` } });
}

// ---------- Variations ----------
export function addVariation(e) {
  const free = () => { for (let i = 0; ; i++) { const n = `Variation ${String.fromCharCode(65 + i)}`; if (i > 24 || !e.variations.some((v) => v.name === n)) return n; } };
  if (!e.variations.length) {
    const a = tempId(e);
    e.variations.push({ id: a, name: free() });
    [...e.details, ...e.steps, ...e.videos].forEach((x) => { x.variation = a; });
    [1, 2].forEach((s) => { if (e.moved[`${s}|`]) e.moved[`${s}|${a}`] = true; });
    e.variation = a;
  }
  const from = e.variation, b = tempId(e), name = free();
  e.variations.push({ id: b, name });
  const own = (x) => x.variation === from;
  e.details.push(...copyLines(e, e.details.filter(own), () => ({ variation: b })));
  e.steps.push(...copyLines(e, e.steps.filter(own), () => ({ variation: b })));
  [1, 2].forEach((s) => {
    const v = videoAt(e, s, from);
    if (v?.link.trim()) e.videos.push({ ...v, id: tempId(e), variation: b });
    if (e.moved[`${s}|${from}`]) e.moved[`${s}|${b}`] = true;
  });
  e.variation = b;
  return { name, from: e.variations.find((v) => v.id === from).name };
}
export function removeVariation(e, id) {
  e.variations = e.variations.filter((v) => v.id !== id);
  ['details', 'steps', 'videos'].forEach((k) => { e[k] = e[k].filter((x) => x.variation !== id); });
  const last = e.variations.length === 1 && e.variations[0].id;
  if (last) { // one way left: its content belongs to the card again
    [1, 2].forEach((side) => {
      const own = videoAt(e, side, last), whole = videoAt(e, side, null);
      if (own?.link.trim() && whole) { Object.assign(whole, { link: own.link, creator: own.creator }); own.link = ''; }
      if (e.moved[`${side}|${last}`]) e.moved[`${side}|`] = true;
    });
    [...e.details, ...e.steps, ...e.videos].forEach((x) => { if (x.variation === last) x.variation = null; });
    e.kept = last;
    e.variations = [];
  }
  e.variation = e.variations[0]?.id || null;
}
export function videoAt(e, side, variation) {
  const at = e.videos.filter((v) => v.side === side && v.variation === variation);
  return at.find((v) => v.link.trim()) || at[0];
}

// ---------- Saving ----------
export function cleanLink(s) {
  const t = s.trim();
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : null;
  } catch { return null; }
}
// What still has to be fixed before the card can be saved, or nothing.
export function problem(e) {
  const c = e.card;
  if (!c.type) return 'Pick what it is: position, submission or transition.';
  if (!c.name.trim()) return 'Give the card a name.';
  if (!e.id && c.type === 'Transition') for (const [end, word] of [['from', 'starts'], ['to', 'ends']]) if (!c[end] && !e.ends[end]) return `Choose where it ${word}.`;
  const bad = e.videos.find((v) => v.link.trim() && !cleanLink(v.link));
  return bad ? `“${bad.link.trim()}” is not a web address. Paste the whole link.` : '';
}
export async function saveEdit(e) {
  const b = batch(), c = { ...e.card };
  ['from', 'to'].forEach((end) => {
    const n = e.ends[end];
    if (!n) return;
    c[end] = n.create ? M.newCard(b, { type: n.create, name: n.name, tag: c.tag }) : M.bringIn(b, c[end]);
  });
  c.name = c.name.trim();
  c.kind = M.sameValue(c.type, 'kind', c.kind);
  c.target = M.sameValue(c.type, 'target', c.target);
  [1, 2].forEach((s) => { c['side' + s] = c['side' + s].trim() || M.SIDES[c.type][s - 1]; });
  let id = e.id;
  if (!id) id = M.newCard(b, { ...c, source: e.copyOf ? 'copy' : 'mine', copyOf: e.copyOf, aliases: e.copyOf ? [...mem.cards.get(e.copyOf).aliases] : [] });
  else {
    const changed = Object.fromEntries(FIELDS.filter((f) => c[f] !== e.orig[f]).map((f) => [f, c[f]]));
    b.put('cards', { ...b.get('cards', id), ...changed });
  }

  const vars = new Map([[null, null]]);
  e.variations.forEach((v, i) => {
    const real = isTemp(v.id) ? M.lineId(b, id, 'V') : v.id;
    vars.set(v.id, real);
    b.put('variations', { catalogLine: null, ...b.get('variations', real), id: real, cardId: id, name: v.name.trim() || `Variation ${String.fromCharCode(65 + i)}`, order: i + 1 });
  });

  const today = M.today();
  [['details', 'D'], ['steps', 'S']].forEach(([store, letter]) => {
    const slots = new Map();
    e[store].forEach((x) => { const k = slotOf(x); slots.set(k, [...(slots.get(k) || []), x]); });
    slots.forEach((list, slot) => {
      const keep = [];
      list.forEach((x) => {
        const old = !isTemp(x.id) && b.get(store, x.id);
        if (old && x.deleted) b.put(store, { ...old, deleted: today, ...(store === 'details' ? { key: false } : {}) });
        else if (!x.deleted && (old ? !old.deleted : x.text.trim())) keep.push([x, old]);
      });
      const base = Math.max(0, ...b.all(store).filter((d) => d.cardId === id).map((d) => d.order));
      const isNew = keep.filter(([, old]) => !old);
      // Your own new details: the top one is the newest. Everything else counts down the list.
      const own = isNew.filter(([x]) => store === 'details' && !x.placed && (x.entryId || mineNow(x))).reverse();
      const order = new Map([...own, ...isNew.filter((p) => !own.includes(p))].map(([x], i) => [x.id, base + i + 1]));
      const ids = keep.map(([x, old]) => {
        const text = x.text.trim(), base2 = old || { id: M.lineId(b, id, letter), cardId: id, order: order.get(x.id), entryId: x.entryId, catalogLine: x.catalogLine, edited: false, ...(store === 'details' ? { key: false, label: '', placed: x.placed } : {}) };
        const rec = { ...base2, side: x.side, variation: vars.get(x.variation) };
        if (!old) Object.assign(rec, { text, own: !x.entryId && mineNow(x) });
        else if (text && text !== x.was) Object.assign(rec, { text, edited: true, own: !old.entryId });
        if (store === 'details' && (!old || x.key !== x.wasKey)) rec.key = x.key;
        b.put(store, rec);
        return rec.id;
      });
      if (store === 'steps' || e.moved[slot]) ids.forEach((d, i) => b.put(store, { ...b.get(store, d), order: i + 1, ...(store === 'details' ? { placed: true } : {}) }));
      // Only one key point, also if a class starred another one while this was open.
      const star = store === 'details' && keep.findIndex(([x, old]) => x.key && (!old || !x.wasKey));
      if (store === 'details' && star >= 0) {
        const s = b.get('details', ids[star]);
        b.all('details').filter((d) => d.cardId === id && d.key && d.id !== s.id && d.side === s.side && (d.variation || null) === s.variation).forEach((d) => b.put('details', { ...d, key: false }));
      }
    });
  });
  e.videos.forEach((v) => {
    const old = !isTemp(v.id) && b.get('videos', v.id), link = v.link.trim() && cleanLink(v.link);
    if (!link) { if (old) b.put('videos', { ...old, deleted: today }); return; }
    const rec = { ...(old || { id: M.lineId(b, id, 'L'), cardId: id, order: 1, catalogLine: null, edited: false }), side: v.side, variation: vars.get(v.variation), creator: v.creator.trim() };
    b.put('videos', { ...rec, link, edited: old ? old.edited || link !== old.link || rec.creator !== (old.creator || '') : false });
  });

  // Variations that were deleted, and lines a class added while the editor was open.
  const live = [...vars.values()].filter(Boolean);
  b.all('variations').filter((v) => v.cardId === id && !v.deleted && !live.includes(v.id)).forEach((v) => b.put('variations', { ...v, deleted: today }));
  ['details', 'steps', 'videos'].forEach((store) => b.all(store).filter((x) => x.cardId === id && !x.deleted).forEach((x) => {
    const v = x.variation || null;
    if (v && !live.includes(v)) b.put(store, v === e.kept ? { ...x, variation: null } : { ...x, deleted: today });
    else if (!v && live.length && store !== 'videos') b.put(store, { ...x, variation: live[0] });
  }));
  await b.commit();
  e.saved = vars.get(e.variation); // its real ID, now that it has one
  await setMeta('changed', Date.now());
  return id;
}
