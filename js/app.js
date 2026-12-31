// The screens. Each one is a function that returns HTML; taps are handled in one place at the bottom.
import { open, mem, getMeta, setMeta } from './store.js';
import * as M from './model.js';

export const VERSION = '0.2.1';
const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

// ---------- Small helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  close: 'M5 5l10 10M15 5L5 15', plus: 'M10 4v12M4 10h12', search: 'M9 14.5a5.5 5.5 0 100-11 5.5 5.5 0 000 11zM13.5 13.5L17 17',
  check: 'M4 10.5l4 4 8-9', edit: 'M4 16l.8-3.4L13 4.4l2.6 2.6-8.2 8.2z', back: 'M12 5l-5 5 5 5', list: 'M4 5.5h12M4 10h12M4 14.5h12',
  star: 'M10 2.8l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z',
};
const icon = (n, fill = 'none') => `<svg width="20" height="20" viewBox="0 0 20 20" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const niceDate = (iso, opts = { weekday: 'long', day: 'numeric', month: 'short' }) => {
  const p = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
  return p.replace(',', '');
};
const clock = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);
const endText = (id, side) => { const c = M.anyCard(id); return `${c.name} (${M.sideName(c, side).toLowerCase()})`; };
const route = (c) => (c.from && c.to ? `${endText(c.from, c.fromSide)} → ${endText(c.to, c.toSide)}` : 'Not connected yet');
const kindOf = (c) => (c.type === 'Transition' ? c.kind || 'Transition' : c.type);
const tagText = (t) => (t === 'Both' ? 'gi and no-gi' : t.toLowerCase());
const sw = (list, cur, act, cls = '') => `<div class="switch ${cls}">${list.map(([v, t]) => `<button data-act="${act}" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${esc(t)}</button>`).join('')}</div>`;

let toastTimer;
function toast(text, action) {
  toastEl.innerHTML = `<span>${esc(text)}</span>${action ? `<button data-act="${action[1]}">${esc(action[0])}</button>` : ''}`;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(() => { toastEl.hidden = true; }, 4000);
}

// ---------- Moving between screens. The phone's back button works because each screen has an address. ----------
const go = (h) => { if (location.hash === h) render(); else location.hash = h; };
const swap = (h) => { history.replaceState(null, '', h); render(); };

// ---------- The class being logged. Saved at every change, so a call or a locked phone loses nothing. ----------
let draft = null;
const emptyDraft = () => ({ date: M.today(), tag: getMeta('lastTag') || 'Gi', topic: '', classId: null, entries: [], added: 0, q: '', text: '', keyPoint: false, more: [], tech: null, lastSaved: '', ms: 0 });
const keep = () => {
  if (since) { tick(); since = Date.now(); } // the test timer is saved too
  return setMeta('draft', draft).catch(saveFailed);
};
const saveFailed = (e) => { console.error(e); toast('This could not be saved on the phone. Check that it has free space.'); };
// Only counts time with the app on screen, so a phone in your pocket doesn't spoil the 2-minute test.
let since = null;
const tick = () => { if (since && draft) draft.ms += Date.now() - since; since = null; };
const run = () => { if (!since && draft && !document.hidden && location.hash.startsWith('#/log')) since = Date.now(); };

function startLog() {
  if (!draft) draft = emptyDraft();
  keep();
  go(draft.tech ? '#/log/detail' : '#/log');
}
async function finishClass() {
  tick();
  await M.updateClass(draft.classId, { topic: draft.topic.trim(), seconds: Math.round(draft.ms / 1000) });
  last = { entries: draft.entries, added: draft.added, seconds: Math.round(draft.ms / 1000) };
  draft = null;
  await setMeta('draft', null);
}
let last = null;

// ---------- Screen: My map (first version: the list; paths and cards come in session 2) ----------
function screenMap() {
  const n = M.counts();
  const nav = `<nav><button aria-current="page" data-act="home">My map</button><button data-act="soon" data-v="The catalog comes in session 3. Until then, find its cards in Log class.">Catalog</button><button class="log" data-act="log">Log class</button><button data-act="soon" data-v="Review comes in session 3. Your techniques are already being scheduled.">Review</button></nav>`;
  const going = draft && (draft.entries.length || draft.text || draft.tech) ? `<div class="box" style="margin-top:18px"><p>${draft.entries.length ? `Class in progress: ${plural(draft.entries.length, 'technique', 'techniques')} saved.` : 'You started logging a class.'}</p><div class="pair" style="gap:24px"><button class="link" data-act="log">Continue</button>${draft.entries.length ? '<button class="link" style="text-decoration:none" data-act="finish-open">Finish it</button>' : ''}</div></div>` : '';
  const install = installEvent ? '<div class="box" style="margin-top:18px"><p>Add the app to your home screen to open it without internet and keep your data safe.</p><button class="link" data-act="install">Add to home screen</button></div>' : '';
  const remind = M.needsBackup() ? '<div class="box" style="margin-top:18px"><p>You have classes that are not in a backup yet.</p><button class="link" data-act="backup">Save a backup</button></div>' : '';
  const head = `<div style="display:flex;justify-content:space-between;align-items:center"><h1>${n.techniques ? 'My map' : 'Start your map'}</h1><button class="link" data-act="backup">Backup</button></div>`;
  if (!n.techniques) {
    return `<div class="scroll">${head}<p style="margin-top:6px">Log a class to add your first techniques. They join your map here.</p>${going}${install}</div>${nav}`;
  }
  const groups = ['Position', 'Submission', 'Transition'].map((t) => {
    const of = M.liveCards().filter((c) => c.type === t);
    if (!of.length) return '';
    const kinds = [...new Set(of.map((c) => c.kind))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
    return `<h2 class="group">${t}s<span>${of.length}</span></h2>${kinds.map((k) => `<h3 class="sub">${esc(k || 'Other')}</h3>${of.filter((c) => c.kind === k).sort((a, b) => a.name.localeCompare(b.name)).map(techRow).join('')}`).join('')}`;
  }).join('');
  return `<div class="scroll">${head}<p class="soft" style="margin-top:6px">${plural(n.techniques, 'technique', 'techniques')}, ${plural(n.classes, 'class', 'classes')}</p>${going}${install}${remind}${groups}</div>${nav}`;
}
function techRow(c) {
  const own = [...mem.details.values()].filter((d) => d.cardId === c.id && d.entryId && !d.deleted).sort((a, b) => b.order - a.order);
  const sub = c.type === 'Transition' ? (M.isConnected(c) ? route(c) : `Not connected: ${route(c)}`) : c.target;
  return `<div class="tech"><b>${esc(c.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${own.map((d) => `<p class="mine">${d.key ? `<mark>${esc(d.text)}</mark>` : esc(d.text)}</p>`).join('')}</div>`;
}

// ---------- Screen: Log class, find the technique ----------
function screenFind() {
  const classLine = `<div class="top" style="padding:0 20px"><span>${esc(niceDate(draft.date))}</span>${sw([['Gi', 'Gi'], ['No-gi', 'No-gi']], draft.tag, 'tag', 'small')}</div>
    <label class="topic"><input data-in="topic" aria-label="Topic" placeholder="Add a topic (optional)" value="${esc(draft.topic)}" enterkeyhint="done"></label>`;
  return `<div class="top"><h1 style="font-size:26px">Log class</h1><button class="icon" data-act="home" aria-label="Close">${icon('close')}</button></div>
    ${draft.lastSaved ? `<p class="saved">${icon('check')}${esc(draft.lastSaved)} saved</p>` : ''}${classLine}
    <div class="find"><div class="hits" id="hits">${hits()}</div>
    <label class="search">${icon('search')}<input id="q" data-in="q" type="search" aria-label="Search techniques" placeholder="Search or name a technique" value="${esc(draft.q)}" autocomplete="off" autocapitalize="off" autocorrect="off" enterkeyhint="search"></label>
    ${draft.entries.length ? `<button class="second" id="finish" style="margin-top:12px;flex:none" data-act="finish-open" ${finishHidden() ? 'hidden' : ''}>Finish class</button>` : ''}</div>`;
}
// Finish class makes room for the results while you search or the keyboard is open.
// The keyboard makes the app shorter, which is how the app knows it is there.
let tallest = 0;
const finishHidden = () => !!draft?.q.trim() || (app.clientHeight < tallest - 150 && document.activeElement?.tagName === 'INPUT');
function showFinish() {
  const f = document.getElementById('finish');
  if (f) f.hidden = finishHidden();
}
new ResizeObserver(() => { tallest = Math.max(tallest, app.clientHeight); showFinish(); }).observe(app);
addEventListener('focusout', () => setTimeout(showFinish, 250));
function hitSub(c) {
  if (c.type === 'Transition') return esc(route(c));
  return c.type === 'Submission' ? 'The finish itself, from any position' : esc(c.kind || 'Position');
}
function hits() {
  const q = draft.q.trim();
  if (!q) {
    const keptNote = [...draft.more.map((d) => d.text), draft.text.trim()].filter(Boolean).join(' / ');
    const open = draft.tech ? `<div class="box" style="flex:none;margin-bottom:14px"><p>Not saved yet: <b>${esc(techName())}</b></p><button class="link" data-act="resume">Continue</button></div>` : keptNote ? `<div class="box" style="flex:none;margin-bottom:14px"><p>Your note is kept: <span class="mine">${esc(keptNote)}</span>. Pick its technique.</p><button class="link" data-act="forget">Delete the note</button></div>` : '';
    const saved = draft.entries.map((id) => mem.entries.get(id)).filter(Boolean);
    const done = saved.length ? `<p class="sub">Saved in this class. Tap one to edit it.</p>${saved.map(savedRow).join('')}` : '';
    const r = draft.entries.length ? [] : M.recentCards(3); // later in the class, Finish needs the room
    return `${open}${done}${r.length ? `<p class="sub">Logged recently</p>${r.map((c) => hitRow({ c, alias: '' })).join('')}` : ''}<h2 style="margin:16px 0 0">${draft.entries.length ? 'What else did you practice?' : 'What did you practice?'}</h2>`;
  }
  const found = M.search(q);
  const make = `<button class="make" data-act="create">${icon('plus')}<span>Create “${esc(q)}” as a new card</span></button>`;
  if (found.length === 1) {
    const { c, alias } = found[0];
    return `<h2>What did you practice?</h2><button class="one" data-act="pick" data-v="${c.id}"><span class="row"><b>${esc(c.name)}</b><span>${esc(kindOf(c))}, ${tagText(c.tag)}</span></span><span>${hitSub(c)}</span>${alias ? `<span class="soft">Also called <b>${esc(alias)}</b></span>` : ''}</button>${make}`;
  }
  if (!found.length) return `<h2 style="margin-bottom:4px">Nothing called “${esc(q)}” yet</h2><p class="soft" style="margin-bottom:8px">Try another name, or create it.</p>${make}`;
  return `<h2>Which one did you practice?</h2>${found.map(hitRow).join('')}${make}`;
}
const techName = () => (draft.tech.create ? draft.tech.create.name : M.anyCard(draft.tech.ref).name);
function savedRow(e) {
  const c = mem.cards.get(e.cardId);
  const v = e.variation && mem.variations.get(e.variation)?.name;
  const own = [...mem.details.values()].filter((d) => d.entryId === e.id && !d.deleted).map((d) => d.text).join(' / ');
  return `<button class="hit" data-act="reopen" data-v="${e.id}"><span class="row"><b>${esc(c.name)}</b><span class="link" style="min-height:0;color:var(--ink)">Edit</span></span><span>${esc([v, M.sideName(c, e.side)].filter(Boolean).join(', '))}</span>${own ? `<span class="mine">${esc(own)}</span>` : ''}</button>`;
}
const hitRow = ({ c, alias }) => `<button class="hit" data-act="pick" data-v="${c.id}"><span class="row"><b>${esc(c.name)}</b><span>${esc(kindOf(c))}</span></span><span>${hitSub(c)}</span>${alias ? `<span>Also called ${esc(alias)}</span>` : ''}</button>`;

// ---------- Screen: create a new card ----------
const NEW_SIDES = (type) => M.SIDES[type];
const endLabel = (e) => (e ? (e.create ? `${e.name} (${NEW_SIDES(e.create)[e.side - 1].toLowerCase()})` : endText(e.id, e.side)) : '');
function screenCreate() {
  const n = draft.newCard;
  const tr = n.type === 'Transition';
  const pick = (end, label) => `<button class="line" style="width:100%" data-act="end" data-v="${end}"><span><small>${label}</small>${n[end] ? `<b>${esc(endLabel(n[end]))}</b>` : 'Choose'}</span><span class="link" style="min-height:0">${n[end] ? 'Change' : ''}</span></button>`;
  return `<div class="top"><h1 style="font-size:26px">New card</h1><button class="icon" data-act="back" aria-label="Close">${icon('close')}</button></div>
    <div class="form"><label><span class="ask" style="font-size:17px">Name</span><input class="field" data-in="newName" value="${esc(n.name)}" enterkeyhint="done"></label>
    <div><p class="ask" style="font-size:17px">What is it?</p>${sw([['Position', 'Position'], ['Submission', 'Submission'], ['Transition', 'Transition']], n.type, 'new-type')}
    <p class="soft" style="margin-top:8px;font-size:16px">${n.type === 'Position' ? 'A place you hold or fight from, such as mount.' : n.type === 'Submission' ? 'The finish itself, such as an armbar.' : tr ? 'A move from one technique to another: a sweep, pass, escape or entry.' : 'Pick one to go on.'}</p></div>
    ${tr ? `<div>${pick('from', 'Starts in')}${pick('to', 'Ends in')}</div>` : ''}
    <button class="main bottom" data-act="new-next">Next</button></div>`;
}
function screenEnd(end) {
  return `<div class="top"><h1 style="font-size:26px">${end === 'from' ? 'Where does it start?' : 'Where does it end?'}</h1><button class="icon" data-act="back" aria-label="Close">${icon('close')}</button></div>
    <div class="find"><div class="hits" id="ends">${endHits(end)}</div>
    <label class="search">${icon('search')}<input data-in="endQ" type="search" aria-label="Search positions and submissions" placeholder="Search positions and submissions" autocomplete="off" autocapitalize="off" autocorrect="off" value="${esc(endQ)}"></label></div>`;
}
let endQ = '';
function endHits(end) {
  const q = endQ.trim();
  const ok = (c) => c.type !== 'Transition';
  const list = q ? M.search(q, ok).map((r) => r.c) : M.allCards().filter(ok);
  const row = (name, sub, sides, v) => `<div class="end"><span><b>${esc(name)}</b><small>${esc(sub)}</small></span><div class="switch">${sides.map((s, i) => `<button data-act="end-pick" data-end="${end}" data-side="${i + 1}" ${v}>${esc(s)}</button>`).join('')}</div></div>`;
  return `<p class="sub">Tap your side to choose</p>${list.map((c) => row(c.name, c.kind || c.type, [c.side1, c.side2], `data-id="${c.id}"`)).join('')}${q ? ['Position', 'Submission'].map((t) => row(q.replace(/^./, (x) => x.toUpperCase()), `New ${t.toLowerCase()}`, NEW_SIDES(t), `data-new="${t}"`)).join('') : ''}`;
}

// ---------- Screen: one thing to remember ----------
function screenDetail() {
  const t = draft.tech;
  const c = t.create ? { name: t.create.name, type: t.create.type, side1: M.SIDES[t.create.type][0], side2: M.SIDES[t.create.type][1], tag: draft.tag } : M.anyCard(t.ref);
  const sub = c.type === 'Transition' ? (t.create ? `${endLabel(t.create.from)} → ${endLabel(t.create.to)}` : route(c)) : [c.type, c.kind].filter(Boolean).join(', ');
  const missing = missingEnds(t, c);
  const vars = t.create ? [] : M.variationsOf(t.ref);
  const old = t.create ? [] : M.detailsOf(t.ref, t.side, t.variation);
  const total = old.filter((d) => !t.edits[d.id]?.deleted).length + draft.more.length;
  const other = draft.tag === 'Gi' ? 'gi' : 'no-gi';
  const both = !t.create && (M.needsBothQuestion(c, draft.tag)) ? `<div class="box"><p>${t.both === true ? `Tagged gi and no-gi.` : t.both === false ? `Stays ${c.tag.toLowerCase()} only.` : `This card is tagged ${c.tag.toLowerCase()}. Does it work in ${other} too?`}</p><div style="display:flex;gap:24px">${t.both == null ? `<button class="link" data-act="both" data-v="yes">Yes, tag it both</button><button class="tool" data-act="both" data-v="no">No, ${c.tag.toLowerCase()} only</button>` : '<button class="link" data-act="both" data-v="">Change</button>'}</div></div>` : '';
  return `<div class="top"><span class="soft" style="font-size:16px">${esc(niceDate(draft.date))}, ${draft.tag.toLowerCase()}</span><button class="icon" data-act="drop" aria-label="Choose another technique">${icon('close')}</button></div>
  <div class="form"><div><h1>${esc(c.name)}</h1><p style="font-size:16px;margin-top:2px">${esc(sub)}</p></div>
  ${missing.length ? `<div class="box"><p>Not in your map yet. Add ${missing.length === 1 ? 'it' : 'them'} too?</p><div class="ticks">${missing.map((m) => `<label><input type="checkbox" data-tick="${m.key}" ${t[m.key] ? 'checked' : ''}>${esc(m.name)}</label>`).join('')}</div></div>` : ''}
  ${both}
  ${vars.length ? sw(vars.map((v) => [v.id, v.name]), t.variation, 'variation') : ''}
  ${sw([[1, c.side1], [2, c.side2]], t.side, 'side')}
  <div><label class="ask" for="note">What’s the one thing to remember?</label>
  <textarea id="note" data-in="text" autocapitalize="sentences">${esc(draft.text)}</textarea>
  <p class="error" id="miss" hidden>Write one thing, or tap a detail in All details to change it or star it.</p>
  <div class="tools"><button class="tool" data-act="star" aria-pressed="${draft.keyPoint}">${icon('star', draft.keyPoint ? 'var(--mark)' : 'none')}${draft.keyPoint ? '<mark>Key point</mark>' : 'Key point'}</button><button class="tool" data-act="another">${icon('plus')}Another</button><button class="tool" data-act="all" aria-expanded="${!!t.all}">${icon('list')}All details (${total})</button></div>
  ${draft.more.map((d, i) => line({ id: 'new-' + i, text: d.text, key: d.key, mine: true })).join('')}
  ${t.all ? old.map((d) => line(nowDetail(d))).join('') || '<p class="line soft">No details on this side yet.</p>' : ''}
  ${t.all && old.length ? '<p class="soft" style="font-size:15px;padding-top:8px;border-top:1px solid var(--line)">Tap a detail to change it, delete it or make it the key point.</p>' : ''}</div>
  ${t.leaving ? `<div class="box bottom"><p>Leave without saving your changes to ${esc(c.name)}?</p><div style="display:flex;gap:24px"><button class="link" data-act="leave">Leave</button><button class="tool" data-act="stay">Keep editing</button></div></div>` : ''}
  ${t.entryId ? '<div class="bottom"><button class="main" data-act="add">Save changes</button></div>' : '<div class="pair bottom"><button class="second" data-act="add">Add technique</button><button class="main" data-act="finish">Finish</button></div>'}</div>`;
}
// Existing details are changed in the draft first and only saved with the technique.
const slot = () => `${draft.tech.side}|${draft.tech.variation || ''}`;
const newKey = () => draft.keyPoint || draft.more.some((d) => d.key);
function nowDetail(d) {
  const t = draft.tech, e = t.edits[d.id] || {}, star = t.stars[slot()];
  return { id: d.id, text: e.text ?? d.text, deleted: e.deleted, date: M.detailDate(d), mine: !!d.entryId || (e.text ?? d.text) !== d.text, key: !newKey() && (star === undefined ? d.key : star === d.id) };
}
const hasEdits = () => !!draft.tech && (Object.values(draft.tech.edits).some((e) => e.deleted || e.text?.trim()) || Object.keys(draft.tech.stars).length > 0);
function line(d) {
  if (d.deleted) return `<div class="line"><s class="soft">${esc(d.text)}</s><button class="link" style="flex:none" data-act="undelete" data-v="${d.id}">Undo</button></div>`;
  if (draft.tech.editing === d.id) {
    return `<div class="line" style="display:block"><textarea class="small" data-in="lineText" data-id="${d.id}" aria-label="Detail">${esc(d.text)}</textarea>
      <div class="tools"><button class="tool" data-act="line-star" data-v="${d.id}" aria-pressed="${!!d.key}">${icon('star', d.key ? 'var(--mark)' : 'none')}${d.key ? '<mark>Key point</mark>' : 'Key point'}</button><button class="tool" data-act="line-delete" data-v="${d.id}">${icon('close')}Delete</button><button class="link" data-act="line-done">Done</button></div></div>`;
  }
  return `<button class="line" style="width:100%" data-act="line" data-v="${d.id}"><span class="${d.mine ? 'mine' : ''}">${d.date ? `<small>You, ${niceDate(d.date, { day: 'numeric', month: 'short' })}</small>` : ''}${d.key ? `<mark>${esc(d.text)}</mark>` : esc(d.text)}</span>${icon('edit')}</button>`;
}
function missingEnds(t, c) {
  const ends = t.create ? [['addFrom', t.create.from?.id], ['addTo', t.create.to?.id]] : [['addFrom', c.from], ['addTo', c.to]];
  const seen = new Set();
  return ends.filter(([, id]) => id && !M.inMap(id) && !seen.has(id) && seen.add(id)).map(([key, id]) => ({ key, name: M.anyCard(id).name }));
}

// ---------- Screen: class saved ----------
function screenDone() {
  if (!last) return null;
  const es = last.entries.map((id) => mem.entries.get(id)).filter(Boolean);
  const cards = es.map((e) => ({ e, c: mem.cards.get(e.cardId) }));
  const linked = cards.filter(({ c }) => c.type === 'Transition' && M.isConnected(c));
  const rest = cards.filter((x) => !linked.includes(x));
  const starts = new Map();
  linked.forEach(({ e, c }) => {
    const k = `${M.resolve(c.from)}|${c.fromSide}`;
    if (!starts.has(k)) starts.set(k, { c, ends: new Map() });
    const ends = starts.get(k).ends, k2 = `${M.resolve(c.to)}|${c.toSide}`;
    if (!ends.has(k2)) ends.set(k2, { c, rows: new Map() });
    const rows = ends.get(k2).rows;
    if (!rows.has(c.id) || e.isNew) rows.set(c.id, { c, isNew: e.isNew });
  });
  const two = (id, side) => { const c = M.anyCard(id); return `<b>${esc(c.name)}</b> <span>(${esc(M.sideName(c, side).toLowerCase())})</span>`; };
  const trees = [...starts.values()].map((s) => `<p style="margin-top:28px;font-size:20px">${two(s.c.from, s.c.fromSide)}</p><div class="tree">${[...s.ends.values()].map((x) => `<div class="to"><div class="leaf"><p>${two(x.c.to, x.c.toSide)}</p>${[...x.rows.values()].map((r) => `<p>${esc(r.c.name)}<small>${r.isNew ? 'New' : 'Updated'}</small></p>`).join('')}</div></div>`).join('')}</div>`).join('');
  const newOut = new Set(linked.filter(({ e }) => e.isNew).map(({ c }) => c.id)).size;
  const first = starts.size === 1 && [...starts.values()][0].c;
  const words = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  const lead = first && newOut ? `${words[newOut] || newOut} new ${newOut === 1 ? 'way' : 'ways'} out of ${M.anyCard(first.from).name.toLowerCase()}.` : `${plural(es.length, 'technique', 'techniques')} logged.`;
  const n = M.counts();
  return `<div class="scroll" style="padding-top:36px"><h1>Class saved</h1><p class="soft" style="margin-top:6px">${esc(lead)}</p>${trees}
  ${rest.length ? `<h3 class="sub" style="margin-top:26px">${linked.length ? 'Also logged' : 'In your map'}</h3>${rest.map(({ e, c }) => `<div class="tech"><b>${esc(c.name)}</b><small>${esc(c.type)}, ${e.isNew ? 'new' : 'updated'}${M.isConnected(c) ? '' : ', not connected yet'}</small></div>`).join('')}` : ''}
  <div class="nums"><div><b>${n.classes} <span>+1</span></b>${n.classes === 1 ? 'class' : 'classes'} logged</div><div><b>${n.techniques}${last.added ? ` <span>+${last.added}</span>` : ''}</b>${n.techniques === 1 ? 'technique' : 'techniques'} in your map</div></div>
  <p style="margin-top:20px">Logged in <b>${clock(last.seconds)}</b>. <span class="soft">Timer for the 2-minute test.</span></p>
  ${M.needsBackup() ? '<button class="link" style="align-self:flex-start;margin-top:8px" data-act="backup">Save a backup</button>' : ''}
  <div class="stack" style="margin-top:auto;padding-top:24px"><button class="main" data-act="home">See my map</button></div></div>`;
}

// ---------- Screen: backup ----------
let pending = null; // a backup file that was read and is waiting for a yes
let sure = false;
function screenBackup() {
  const at = getMeta('backedUp');
  const n = M.counts();
  const undo = getMeta('undo');
  const when = (ms) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);
  return `<div class="scroll"><button class="tool" style="margin:-8px 0 0 -8px" data-act="home">${icon('back')}My map</button><h1>Backup</h1>
  <p style="margin:8px 0 16px">Your classes and cards are only on this phone. A backup is one file with a copy of everything, to keep somewhere else.</p>
  <p class="soft" style="margin-bottom:14px">${at ? `Last backup: ${when(at)}.${M.needsBackup() ? ' There are changes since then.' : ''}` : 'No backup yet.'}</p>
  <div class="stack"><button class="main" data-act="share">Save a backup</button><button class="quiet" data-act="download">Save to this phone’s Downloads</button></div>
  <p class="soft" style="margin-top:4px;font-size:16px">Choose Drive or email if you can, so it survives a lost phone.</p>
  <div class="sect"><h2>Restore</h2>${pending ? `<p>This backup has ${plural(pending.classes, 'class', 'classes')} and ${plural(pending.techniques, 'technique', 'techniques')}, saved ${when(Date.parse(pending.saved))}. It replaces what is on this phone now: ${plural(n.classes, 'class', 'classes')} and ${plural(n.techniques, 'technique', 'techniques')}.</p><div class="stack"><button class="main" data-act="restore-yes">Replace with this backup</button><button class="quiet" data-act="restore-no">Cancel</button></div>` : `<p>Bring everything back from a backup file. To find one in Drive, open the menu (☰) in the file list. You see what it holds before anything changes.</p><button class="second" data-act="restore">Choose a backup file</button>${undo ? `<button class="link" data-act="undo">Undo the last restore or erase (${when(undo.when)})</button>` : ''}`}<input type="file" id="file" accept="text/plain" hidden></div>
  <div class="sect"><h2>Start over</h2>${sure ? `<p>This erases ${plural(n.classes, 'class', 'classes')} and ${plural(n.techniques, 'technique', 'techniques')} from this phone.</p><div class="stack"><button class="main" data-act="erase-yes">Erase everything</button><button class="quiet" data-act="erase-no">Cancel</button></div>` : '<p>Empty the map after trying the app with test classes.</p><button class="link" data-act="erase">Erase everything…</button>'}</div>
  <p class="soft" style="margin-top:28px;font-size:15px">Version ${VERSION}</p></div>`;
}
const fileName = () => { const d = new Date(); return `bjj-app-backup-${M.today()}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.txt`; };
async function saved() { await setMeta('backedUp', Date.now()); render(); toast('Backup saved.'); }
function download() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([M.backupText()], { type: 'text/plain' }));
  a.download = fileName();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return saved();
}
async function share() {
  // A .txt file, because Chrome's share menu refuses .json files.
  const file = new File([M.backupText()], fileName(), { type: 'text/plain' });
  if (!navigator.canShare?.({ files: [file] })) return download();
  try { await navigator.share({ files: [file], title: 'BJJ App backup' }); } catch (e) {
    if (e.name === 'AbortError') return toast('No backup saved.');
    return download();
  }
  return saved();
}

// ---------- Drawing ----------
const SCREENS = {
  '#/': screenMap, '#/log': screenFind, '#/log/new': screenCreate, '#/log/from': () => screenEnd('from'), '#/log/to': () => screenEnd('to'),
  '#/log/detail': screenDetail, '#/log/done': screenDone, '#/backup': screenBackup,
};
let shown = '';
function render() {
  let h = location.hash || '#/';
  if (!SCREENS[h]) h = '#/';
  if (h.startsWith('#/log') && h !== '#/log/done' && !draft) h = '#/';
  if (h === '#/log/detail' && !draft.tech) h = '#/log';
  if (['#/log/new', '#/log/from', '#/log/to'].includes(h) && !draft.newCard) h = '#/log';
  if (h === '#/log/done' && !last) h = '#/';
  if ((location.hash || '#/') !== h) history.replaceState(null, '', h);
  const same = shown === h;
  const box = app.querySelector('.scroll,.form');
  const top = same && box ? box.scrollTop : 0;
  if (!same) { endQ = ''; sure = false; if (h !== '#/backup') pending = null; }
  app.innerHTML = SCREENS[h]();
  shown = h;
  const now = app.querySelector('.scroll,.form');
  if (now) now.scrollTop = top;
  // Nothing here puts the cursor in a text box: the keyboard opens only when you tap one.
  if (!same) { toastEl.hidden = true; offerUpdate(); }
  if (h.startsWith('#/log') && h !== '#/log/done') run(); else tick();
}

// ---------- Saving a technique ----------
let busy = false;
async function saveTech() {
  const notes = [...draft.more, { text: draft.text, key: draft.keyPoint }].filter((n) => n.text.trim());
  // Rewording or starring a detail that is already there counts as the one thing.
  if (!notes.length && !hasEdits() && !draft.tech.entryId) {
    document.getElementById('miss').hidden = false;
    document.getElementById('note').classList.add('miss');
    document.getElementById('note').scrollIntoView({ block: 'center' });
    return false;
  }
  const t = draft.tech;
  const name = t.create ? t.create.name.trim() : M.anyCard(t.ref).name;
  const r = await M.saveTechnique(draft, { ...t, notes });
  Object.assign(draft, { classId: r.classId, entries: [...new Set([...draft.entries, r.entryId])], added: draft.added + r.added, tech: null, newCard: null, text: '', keyPoint: false, more: [], q: '', lastSaved: name });
  await keep();
  return true;
}
function startTech(tech) {
  draft.tech = { side: 1, variation: null, addFrom: true, addTo: true, both: null, all: false, edits: {}, stars: {}, editing: null, entryId: null, ...tech };
  keep();
  go('#/log/detail');
}

// ---------- What each button does ----------
const DO = {
  home: () => go('#/'), back: () => history.back(), log: startLog, backup: () => go('#/backup'),
  soon: (v) => toast(v),
  tag: (v) => { draft.tag = v; setMeta('lastTag', v); if (draft.classId) M.updateClass(draft.classId, { tag: v }); keep(); render(); },
  pick: (v) => {
    const again = [...draft.entries].reverse().find((id) => mem.entries.get(id)?.cardId === M.resolve(v));
    if (again) return DO.reopen(again); // already logged today: open it instead of logging it twice
    return DO.fresh(v);
  },
  reopen: (v) => {
    const e = mem.entries.get(v);
    if (draft.tech?.entryId === v) return go('#/log/detail');
    startTech({ ref: e.cardId, side: e.side, variation: e.variation, entryId: v, all: true });
  },
  forget: () => { draft.text = ''; draft.more = []; draft.keyPoint = false; keep(); render(); },
  resume: () => go('#/log/detail'),
  fresh: (v) => startTech({ ref: v, side: M.defaultSide(v), variation: M.defaultVariation(v) }),
  create: () => { draft.newCard = { name: draft.q.trim().replace(/^./, (c) => c.toUpperCase()), type: '', from: null, to: null }; keep(); go('#/log/new'); },
  'new-type': (v) => { draft.newCard.type = v; keep(); render(); },
  end: (v) => go('#/log/' + v),
  'end-pick': (_, d) => {
    draft.newCard[d.end] = d.new ? { create: d.new, name: endQ.trim().replace(/^./, (c) => c.toUpperCase()), side: +d.side } : { id: d.id, side: +d.side };
    keep();
    history.back();
  },
  'new-next': () => {
    const n = draft.newCard;
    if (!n.name.trim()) return toast('Give the card a name.');
    if (!n.type) return toast('Pick what it is: position, submission or transition.');
    if (n.type === 'Transition' && !(n.from && n.to)) return toast(`Choose where it ${n.from ? 'ends' : 'starts'}.`);
    if (n.type !== 'Transition') { n.from = null; n.to = null; }
    startTech({ create: { ...n } });
  },
  side: (v) => { draft.tech.side = +v; draft.tech.editing = null; keep(); render(); },
  variation: (v) => { draft.tech.variation = v; draft.tech.editing = null; keep(); render(); },
  both: (v) => { draft.tech.both = v === '' ? null : v === 'yes'; keep(); render(); },
  star: () => { draft.keyPoint = !draft.keyPoint; if (draft.keyPoint) delete draft.tech.stars[slot()]; if (draft.keyPoint) draft.more.forEach((d) => { d.key = false; }); keep(); render(); },
  another: () => {
    if (draft.text.trim()) { draft.more.push({ text: draft.text.trim(), key: draft.keyPoint }); draft.text = ''; draft.keyPoint = false; keep(); render(); }
  },
  line: (v) => { draft.tech.editing = v; keep(); render(); },
  'line-done': () => { draft.tech.editing = null; draft.more = draft.more.filter((d) => d.text.trim()); keep(); render(); },
  'line-star': (v) => {
    const t = draft.tech, i = v.startsWith('new-') ? +v.slice(4) : -1;
    if (i >= 0) {
      const on = !draft.more[i].key;
      draft.more.forEach((d, n) => { d.key = on && n === i; });
      if (on) { draft.keyPoint = false; delete t.stars[slot()]; }
    } else {
      const d = nowDetail(M.detailsOf(t.ref, t.side, t.variation).find((x) => x.id === v));
      t.stars[slot()] = d.key ? '' : v;
      draft.keyPoint = false;
      draft.more.forEach((x) => { x.key = false; });
    }
    keep(); render();
  },
  'line-delete': (v) => {
    if (v.startsWith('new-')) draft.more.splice(+v.slice(4), 1); else draft.tech.edits[v] = { deleted: true };
    draft.tech.editing = null; keep(); render();
  },
  undelete: (v) => { delete draft.tech.edits[v]; keep(); render(); },
  all: () => { draft.tech.all = !draft.tech.all; draft.tech.editing = null; keep(); render(); },
  // Closing keeps what you typed, in case you only picked the wrong technique.
  drop: () => {
    if (!hasEdits() && !(draft.tech.entryId && (draft.text.trim() || draft.more.length))) return DO.leave();
    draft.tech.leaving = true;
    render();
    app.querySelector('[data-act=leave]').scrollIntoView({ block: 'center' });
  },
  stay: () => { draft.tech.leaving = false; render(); },
  leave: () => { if (draft.tech.entryId) { draft.text = ''; draft.more = []; draft.keyPoint = false; } draft.tech = null; draft.newCard = null; keep(); swap('#/log'); },
  add: async () => { if (await saveTech()) swap('#/log'); },
  finish: async () => { if (await saveTech()) { await finishClass(); swap('#/log/done'); } },
  'finish-open': async () => {
    if (draft.text.trim() || draft.more.length || hasEdits()) { setTimeout(toast, 150, draft.tech ? 'Save this technique first, or close it.' : 'You have a note without a technique.'); return go(draft.tech ? '#/log/detail' : '#/log'); }
    await finishClass();
    if (location.hash.startsWith('#/log')) swap('#/log/done'); else go('#/log/done');
  },
  share, download,
  restore: () => document.getElementById('file').click(),
  'restore-yes': async () => { await M.restore(pending.data); pending = null; draft = null; render(); toast('Backup restored.'); },
  'restore-no': () => { pending = null; render(); },
  undo: async () => { await M.undoRestore(); render(); toast('Back to how it was.'); },
  erase: () => { sure = true; render(); }, 'erase-no': () => { sure = false; render(); },
  'erase-yes': async () => { await M.restore({}); draft = null; sure = false; last = null; render(); toast('Everything erased.'); },
  install: async () => { const e = installEvent; installEvent = null; await e.prompt(); render(); },
  update: () => { waiting?.postMessage('update'); },
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || busy) return;
  busy = true; // a double tap can't save twice
  try { await DO[b.dataset.act](b.dataset.v, b.dataset); } catch (err) { saveFailed(err); } finally { busy = false; }
});
document.addEventListener('input', (e) => {
  const k = e.target.dataset.in, v = e.target.value;
  if (!k) return;
  if (k === 'endQ') { endQ = v; document.getElementById('ends').innerHTML = endHits(location.hash.endsWith('from') ? 'from' : 'to'); return; }
  if (k === 'lineText') {
    const id = e.target.dataset.id;
    if (id.startsWith('new-')) draft.more[+id.slice(4)].text = v;
    else if (v.trim() && v !== M.detailsOf(draft.tech.ref, draft.tech.side, draft.tech.variation).find((d) => d.id === id).text) draft.tech.edits[id] = { text: v };
    else delete draft.tech.edits[id]; // emptied or back to the original: no change
    keep();
    return;
  }
  if (k === 'newName') draft.newCard.name = v; else draft[k] = v;
  if (k === 'q') { const h = document.getElementById('hits'); h.innerHTML = hits(); h.scrollTop = 0; showFinish(); }
  if (k === 'text') { e.target.classList.remove('miss'); document.getElementById('miss').hidden = true; }
  keep();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
document.addEventListener('change', async (e) => {
  if (e.target.dataset.tick) { draft.tech[e.target.dataset.tick] = e.target.checked; keep(); }
  if (e.target.id === 'file' && e.target.files[0]) {
    try { pending = M.readBackup(await e.target.files[0].text()); render(); } catch (err) { toast(err.message); }
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { tick(); if (draft) keep(); } else run(); });
addEventListener('hashchange', render);

// ---------- Home screen icon, offline copy and updates ----------
let installEvent = null;
let waiting = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; if (shown === '#/') render(); });
addEventListener('appinstalled', () => { installEvent = null; if (shown === '#/') render(); });
// Offered on My map only, so it never covers the buttons while you log a class.
function offerUpdate() { if (waiting && shown === '#/') toast('A new version is ready.', ['Update', 'update']); }
async function offline() {
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller;
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const offer = (w) => { waiting = w; offerUpdate(); };
  if (reg.waiting && had) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}

// ---------- Start ----------
try {
  await open();
  navigator.storage?.persist?.(); // asks Chrome not to clear the data when space is low
  draft = getMeta('draft') || null;
  if (draft?.tech) draft.tech = { edits: {}, stars: {}, editing: null, entryId: null, ...draft.tech }; // drafts from version 0.1
  // A class left open on another day is closed by itself; an unsaved note is kept.
  if (draft && draft.date !== M.today() && !draft.text && !draft.more.length && !hasEdits()) {
    if (draft.classId) await finishClass(); else draft = null;
    last = null;
  }
  render();
  offline().catch(console.error);
} catch (e) {
  console.error(e);
  app.innerHTML = '<div class="scroll"><h1>The app could not open its data</h1><p style="margin-top:10px">Close it and open it again. If it keeps happening, tell Claude this message:</p><p class="soft" style="margin-top:10px">' + esc(e?.message || e) + '</p></div>';
}
