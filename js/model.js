// The rules of the app: cards, connections, search, capture and backup. No screens here.
import { CATALOG, CATALOG_VERSION } from './catalog.js';
import { mem, batch, snapshot, replaceAll, setMeta, getMeta, BACKUP_STORES } from './store.js';

const CAT = new Map(CATALOG.map((c) => [c.id, c]));
export const isCatalogId = (id) => CAT.has(id);
export const SIDES = { Position: ['Top', 'Bottom'], Submission: ['Attack', 'Defend'], Transition: ['Attack', 'Defend'] };

// The values the lists start with. Yours are added to them once you use them.
const VALUES = {
  kind: {
    Position: ['Guard', 'Top control', 'Back control', 'Turtle', 'Standing', 'Leg entanglement', 'Scramble'],
    Submission: ['Joint lock', 'Choke', 'Compression', 'Crank'],
    Transition: ['Pass', 'Sweep', 'Escape', 'Counter', 'Advance', 'Entry'],
  },
  target: { Submission: ['Arm', 'Shoulder', 'Elbow', 'Wrist', 'Knee', 'Ankle', 'Foot', 'Neck', 'Spine', 'Torso'] },
};
export function valuesFor(type, field) {
  const list = [...(VALUES[field][type] || [])];
  [...CATALOG, ...liveCards()].filter((c) => c.type === type && c[field]).forEach((c) => { if (!list.some((v) => fold(v) === fold(c[field]))) list.push(c[field]); });
  return list;
}
// "sweep " and "Sweep" are the same value.
export function sameValue(type, field, text) {
  const t = text.trim();
  return valuesFor(type, field).find((v) => fold(v) === fold(t)) || t.replace(/^./, (x) => x.toUpperCase());
}

// ---------- Dates ----------
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

// ---------- IDs ----------
function newId() {
  const abc = '23456789abcdefghjkmnpqrstuvwxyz';
  const a = crypto.getRandomValues(new Uint8Array(8));
  return 'U-' + [...a].map((x) => abc[x % abc.length]).join('');
}
// Lines are numbered per card and a number is never used twice, even after deleting.
export function lineId(b, cardId, letter) {
  const card = b.get('cards', cardId);
  const n = (card.counters?.[letter] || 0) + 1;
  b.put('cards', { ...card, counters: { ...card.counters, [letter]: n } });
  return letter === 'V' ? `${cardId}-V${n}` : `${cardId}-${letter}${String(n).padStart(2, '0')}`;
}

// ---------- Reading cards ----------
export const liveCards = (b) => (b ? b.all('cards') : [...mem.cards.values()]).filter((c) => !c.deleted);
export const copyOf = (catId, b) => liveCards(b).find((c) => c.catalogId === catId);
export const resolve = (id, b) => (isCatalogId(id) ? copyOf(id, b)?.id || id : id);
// Works for your cards and for catalog cards.
export const anyCard = (id) => { const r = resolve(id); return mem.cards.get(r) || CAT.get(r); };
// Your cards plus the catalog cards you don't have yet, A to Z.
export const allCards = () => [...liveCards(), ...CATALOG.filter((c) => !copyOf(c.id))].sort((a, b) => a.name.localeCompare(b.name));
export const inMap = (id) => { const c = mem.cards.get(resolve(id)); return !!c && !c.deleted; };
export const sideName = (card, side) => (side === 1 ? card.side1 : card.side2);
const byOrder = (a, b) => a.order - b.order;

export function variationsOf(id) {
  const r = resolve(id);
  if (CAT.has(r)) return CAT.get(r).variations;
  return [...mem.variations.values()].filter((v) => v.cardId === r && !v.deleted).sort(byOrder);
}
// A variation that no longer exists falls back to the first one, or to none.
export function liveVariation(id, variation) {
  const vs = variationsOf(id);
  return vs.some((v) => v.id === variation) ? variation : vs[0]?.id || null;
}
export const isMine = (d) => !!(d.entryId || d.own);
export function detailsOf(id, side, variation) {
  const r = resolve(id);
  const list = CAT.has(r) ? CAT.get(r).details : [...mem.details.values()].filter((d) => d.cardId === r);
  // Yours first, the newest on top. Once you move a line, the order you chose stays, and only new lines go above it.
  const rank = (d) => (d.placed ? 1 : isMine(d) ? 0 : 2);
  return list.filter((d) => !d.deleted && d.side === side && (d.variation || null) === (variation || null))
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? b.order - a.order : a.order - b.order));
}
export const detailDate = (d) => { const e = d.entryId && mem.entries.get(d.entryId); return e ? mem.classes.get(e.classId)?.date : null; };

export function stepsOf(id, side, variation) {
  const r = resolve(id);
  const list = CAT.has(r) ? CAT.get(r).steps : [...mem.steps.values()].filter((s) => s.cardId === r);
  return list.filter((s) => !s.deleted && s.side === side && (s.variation || null) === (variation || null)).sort(byOrder);
}
// A variation without its own video shows the one for the whole card.
export function videoOf(id, side, variation) {
  const r = resolve(id);
  const list = (CAT.has(r) ? CAT.get(r).videos : [...mem.videos.values()].filter((v) => v.cardId === r))
    .filter((v) => !v.deleted && v.side === side && v.link).sort(byOrder);
  return list.find((v) => variation && v.variation === variation) || list.find((v) => !v.variation) || null;
}

// The side you logged last; if never logged, the side with more connections; then side 1.
export function defaultSide(id) {
  const r = resolve(id);
  const card = anyCard(id);
  const last = [...mem.entries.values()].filter((e) => e.cardId === r).sort((a, b) => b.created - a.created)[0];
  if (last) return last.side;
  if (card.type === 'Transition') return 1;
  const ids = [r, card.catalogId].filter(Boolean);
  const n = [0, 0, 0];
  [...liveCards(), ...CATALOG].forEach((c) => {
    if (ids.includes(c.from)) n[c.fromSide]++;
    if (ids.includes(c.to)) n[c.toSide]++;
  });
  return n[2] > n[1] ? 2 : 1;
}
export function defaultVariation(id) {
  const vs = variationsOf(id);
  if (!vs.length) return null;
  const last = [...mem.entries.values()].filter((e) => e.cardId === resolve(id) && e.variation).sort((a, b) => b.created - a.created)[0];
  return last && vs.some((v) => v.id === last.variation) ? last.variation : vs[0].id;
}

// ---------- Search ----------
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const squash = (s) => fold(s).replace(/[^a-z0-9]/g, '');
function score(name, q) {
  const n = fold(name), sq = squash(q);
  if (n === q || squash(name) === sq) return 0;
  if (n.startsWith(q) || (sq && squash(name).startsWith(sq))) return 1;
  const words = n.split(/[^a-z0-9ñ]+/);
  const parts = q.split(/\s+/);
  if (parts.every((p) => words.some((w) => w.startsWith(p)))) return 2;
  if (parts.every((p) => n.includes(p)) || (sq && squash(name).includes(sq))) return 3;
  return 99;
}
// Your map first knows your names; catalog cards appear only if you don't have them yet.
export function search(text, filter = () => true) {
  const q = fold(text);
  if (!q) return [];
  const pool = [...liveCards(), ...CATALOG.filter((c) => !copyOf(c.id))].filter(filter);
  return pool.map((c) => {
    const s = score(c.name, q);
    const others = [...c.aliases, ...(c.catalogId ? [CAT.get(c.catalogId)?.name].filter((n) => n && n !== c.name) : [])];
    const best = others.map((a) => [score(a, q), a]).sort((x, y) => x[0] - y[0])[0] || [99, ''];
    return best[0] < s ? { c, s: best[0] + 0.5, alias: best[1] } : { c, s, alias: '' };
  }).filter((r) => r.s < 99).sort((a, b) => a.s - b.s || a.c.name.length - b.c.name.length || a.c.name.localeCompare(b.c.name));
}
export function recentCards(n) {
  const ids = [];
  [...mem.entries.values()].sort((a, b) => b.created - a.created).forEach((e) => { if (!ids.includes(e.cardId)) ids.push(e.cardId); });
  return ids.map((id) => mem.cards.get(id)).filter((c) => c && !c.deleted).slice(0, n);
}

// ---------- Adding cards ----------
export function newCard(b, fields) {
  const id = newId();
  const [side1, side2] = SIDES[fields.type];
  b.put('cards', {
    id, aliases: [], kind: '', target: '', tag: 'Gi', bothAsked: false, side1, side2, from: null, fromSide: null, to: null, toSide: null,
    notes: '', source: 'mine', copyOf: null, catalogId: null, catalogVersion: null, created: today(), deleted: null, counters: {}, ...fields,
  });
  b.put('schedule', { id, interval: 1, next: addDays(today(), 1) });
  return id;
}

// A full copy with its own IDs. Each line remembers the catalog line it came from.
export function addFromCatalog(b, catId) {
  const have = copyOf(catId, b);
  if (have) { rewire(b, catId, have.id); return have.id; }
  const c = CAT.get(catId);
  const id = newCard(b, {
    type: c.type, name: c.name, aliases: [...c.aliases], kind: c.kind, target: c.target, tag: c.tag, side1: c.side1, side2: c.side2,
    from: c.from && resolve(c.from, b), fromSide: c.fromSide, to: c.to && resolve(c.to, b), toSide: c.toSide,
    source: 'catalog', catalogId: c.id, catalogVersion: CATALOG_VERSION,
  });
  const vars = new Map([[null, null]]);
  c.variations.forEach((v, i) => {
    const vid = lineId(b, id, 'V');
    vars.set(v.id, vid);
    b.put('variations', { id: vid, cardId: id, name: v.name, order: i + 1, catalogLine: v.id });
  });
  [['steps', 'S'], ['details', 'D'], ['videos', 'L']].forEach(([store, letter]) => c[store].forEach((x) => {
    b.put(store, { ...x, id: lineId(b, id, letter), cardId: id, variation: vars.get(x.variation), catalogLine: x.id, edited: false });
  }));
  rewire(b, catId, id);
  return id;
}
// Transitions that were waiting for a catalog card, or that used a copy you deleted, now point to this one.
function rewire(b, catId, id) {
  const old = new Set([catId, ...b.all('cards').filter((c) => c.deleted && c.catalogId === catId).map((c) => c.id)]);
  b.all('cards').forEach((t) => {
    if (old.has(t.from) || old.has(t.to)) b.put('cards', { ...t, from: old.has(t.from) ? id : t.from, to: old.has(t.to) ? id : t.to });
  });
}
// Puts a card in your map. A catalog card you deleted comes back as a clean copy; one you created yourself comes back as it was.
export function bringIn(b, id) {
  if (isCatalogId(id)) return addFromCatalog(b, id);
  const c = b.get('cards', id);
  if (!c.deleted) return id;
  return CAT.has(c.catalogId) ? addFromCatalog(b, c.catalogId) : undelete(b, id);
}
function undelete(b, id) {
  const c = b.get('cards', id);
  if (c.deleted) b.put('cards', { ...c, deleted: null });
  return id;
}
// Undo, right after deleting: the card exactly as it was.
export async function undoDelete(id) {
  const b = batch();
  undelete(b, id);
  await b.commit();
  await setMeta('changed', Date.now());
}
// A deleted card is hidden, not erased. Its moves stay, not connected.
export async function deleteCard(id) {
  const b = batch();
  b.put('cards', { ...b.get('cards', id), deleted: today() });
  await b.commit();
  await setMeta('changed', Date.now());
}
export const movesOf = (id) => liveCards().filter((t) => t.type === 'Transition' && t.id !== id && [t.from, t.to].some((e) => e && resolve(e) === id));

// ---------- Capture ----------
// tech = { ref } for an existing card or { create: {type, name, from, to} }, plus side, variation, notes, addFrom, addTo, both.
// tech.entryId: a technique already saved in this class, opened again.
// tech.edits = { detailId: { text } or { deleted: true } }; tech.stars = { 'side|variation': detailId, or '' for none }.
export async function saveTechnique(draft, tech) {
  const b = batch();
  const before = new Set(liveCards(b).map((c) => c.id));
  let cls = draft.classId && b.get('classes', draft.classId);
  if (!cls) cls = b.put('classes', { id: newId(), date: draft.date, tag: draft.tag, topic: draft.topic, created: Date.now(), seconds: null });

  let cardId;
  if (tech.create) {
    const n = tech.create;
    const end = (e) => (!e ? null : e.create ? newCard(b, { type: e.create, name: e.name, tag: draft.tag }) : e.id);
    const from = end(n.from), to = end(n.to);
    const toType = n.to && (n.to.create || anyCard(n.to.id).type);
    cardId = newCard(b, {
      type: n.type, name: n.name.trim(), tag: draft.tag, from, fromSide: n.from?.side || null, to, toSide: n.to?.side || null,
      kind: n.type === 'Transition' && toType === 'Submission' ? 'Entry' : '',
    });
  } else cardId = isCatalogId(tech.ref) ? addFromCatalog(b, tech.ref) : undelete(b, tech.ref); // deleted while you were logging it: keep what you wrote

  [['from', tech.addFrom], ['to', tech.addTo]].forEach(([end, add]) => {
    const id = b.get('cards', cardId)[end];
    if (id && add) bringIn(b, id);
  });

  const card = b.get('cards', cardId);
  if (needsBothQuestion(card, draft.tag)) b.put('cards', { ...card, bothAsked: true, tag: tech.both === true ? 'Both' : card.tag });

  // The chosen variation can be a catalog one; use its copy.
  // If it was deleted in the editor meanwhile, use the first one.
  const vars = b.all('variations').filter((v) => v.cardId === cardId && !v.deleted).sort(byOrder);
  const ownVariation = (id) => (vars.find((v) => v.id === id || (id && v.catalogLine === id)) || vars[0])?.id || null;
  const variation = ownVariation(tech.variation);
  const notes = tech.notes.filter((n) => n.text.trim());
  // Reopened: keep the same entry, unless you wrote something new on another side or variation.
  const old = tech.entryId && b.get('entries', tech.entryId);
  const reuse = old && (!notes.length || (old.side === tech.side && ownVariation(old.variation) === variation));
  const entry = reuse ? old : b.put('entries', { id: newId(), classId: cls.id, cardId, side: tech.side, variation, created: Date.now(), isNew: !before.has(cardId) });

  const sameList = (d) => d.cardId === cardId && d.side === tech.side && (d.variation || null) === variation;
  // Changes to details that were already on the card. Edits may name catalog lines; use your copies.
  const ownDetail = (id) => b.all('details').find((d) => d.cardId === cardId && (d.id === id || d.catalogLine === id));
  Object.entries(tech.edits || {}).forEach(([id, e]) => {
    const d = ownDetail(id);
    if (!d || d.deleted) return;
    if (e.deleted) b.put('details', { ...d, deleted: today(), key: false });
    // Once you reword a catalog detail it is your own, so it gets the class date like your other notes.
    else if (e.text.trim() && e.text.trim() !== d.text) b.put('details', { ...d, text: e.text.trim(), edited: true, entryId: d.entryId || entry.id });
  });
  Object.entries(tech.stars || {}).forEach(([slot, id]) => {
    const [side, v] = slot.split('|');
    const chosen = id && ownDetail(id)?.id;
    b.all('details').filter((d) => d.cardId === cardId && !d.deleted && d.side === +side && (d.variation || null) === ownVariation(v))
      .forEach((d) => { if (d.key !== (d.id === chosen)) b.put('details', { ...d, key: d.id === chosen }); });
  });

  notes.forEach((n) => {
    if (n.key) b.all('details').filter((d) => sameList(d) && d.key).forEach((d) => b.put('details', { ...d, key: false }));
    const order = Math.max(0, ...b.all('details').filter(sameList).map((d) => d.order)) + 1;
    b.put('details', { id: lineId(b, cardId, 'D'), cardId, side: tech.side, variation, order, text: n.text.trim(), key: !!n.key, label: '', entryId: entry.id });
  });
  await b.commit();
  await setMeta('changed', Date.now());
  return { classId: cls.id, entryId: entry.id, cardId, added: liveCards().filter((c) => !before.has(c.id)).length };
}
export const needsBothQuestion = (card, tag) => card.tag !== 'Both' && card.tag !== tag && !card.bothAsked;

export async function updateClass(id, fields) {
  const b = batch();
  b.put('classes', { ...b.get('classes', id), ...fields });
  await b.commit();
  await setMeta('changed', Date.now());
}

// ---------- Counts, always calculated ----------
export const counts = () => ({ classes: mem.classes.size, techniques: liveCards().length });
export const isConnected = (t) => t.type !== 'Transition' || (inMap(t.from) && inMap(t.to));

// ---------- Paths, always calculated from the transition cards ----------
const byName = (a, b) => a.name.localeCompare(b.name);
export const transitions = () => liveCards().filter((c) => c.type === 'Transition' && isConnected(c));
export function ways(id, side) {
  const r = resolve(id);
  const at = (end) => transitions().filter((t) => resolve(t[end]) === r && t[end + 'Side'] === side).sort(byName);
  return { in: at('to'), out: at('from') };
}
// Ways that share the same other end are shown together: positions first, then A to Z.
export function groupWays(list, end) {
  const groups = new Map();
  list.forEach((t) => {
    const id = resolve(t[end]), side = t[end + 'Side'], k = `${id}|${side}`;
    if (!groups.has(k)) groups.set(k, { id, side, card: anyCard(id), rows: [] });
    groups.get(k).rows.push(t);
  });
  return [...groups.values()].sort((a, b) => (a.card.type !== 'Position') - (b.card.type !== 'Position') || byName(a.card, b.card) || a.side - b.side);
}
// Adds the start or end that a transition is waiting for.
export async function addMissing(id) {
  const b = batch();
  bringIn(b, id);
  await b.commit();
  await setMeta('changed', Date.now());
}

// ---------- Backup ----------
export function backupText() {
  return JSON.stringify({ app: 'bjj-app', format: 1, saved: new Date().toISOString(), catalogVersion: CATALOG_VERSION, data: snapshot() });
}
export function readBackup(text) {
  let f;
  try { f = JSON.parse(text); } catch { throw new Error('This file is not a BJJ App backup.'); }
  if (f?.app !== 'bjj-app' || !f.data) throw new Error('This file is not a BJJ App backup.');
  if (f.format > 1) throw new Error('This backup comes from a newer version of the app. Update the app first.');
  const bad = BACKUP_STORES.some((s) => !Array.isArray(f.data[s]) || f.data[s].some((r) => !r || typeof r.id !== 'string'));
  if (bad) throw new Error('This backup is incomplete, so nothing was changed.');
  return { data: f.data, saved: f.saved, classes: f.data.classes.length, techniques: f.data.cards.filter((c) => !c.deleted).length };
}
export async function restore(data) {
  await setMeta('undo', { when: Date.now(), data: snapshot() });
  await replaceAll(data);
  await setMeta('draft', null);
  await setMeta('edit', null);
}
export async function undoRestore() {
  const u = getMeta('undo');
  if (!u) return;
  await replaceAll(u.data);
  await setMeta('edit', null);
  await setMeta('undo', null);
}
export const needsBackup = () => mem.cards.size > 0 && (getMeta('changed') || 0) > (getMeta('backedUp') || 0);
