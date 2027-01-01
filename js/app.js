// The screens. Each one is a function that returns HTML; taps are handled in one place at the bottom.
import { open, mem, getMeta, setMeta } from './store.js';
import * as M from './model.js';
import * as E from './edit.js';

export const VERSION = '0.4.0';
const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

// ---------- Small helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  close: 'M5 5l10 10M15 5L5 15', plus: 'M10 4v12M4 10h12', search: 'M9 14.5a5.5 5.5 0 100-11 5.5 5.5 0 000 11zM13.5 13.5L17 17',
  check: 'M4 10.5l4 4 8-9', edit: 'M4 16l.8-3.4L13 4.4l2.6 2.6-8.2 8.2z', back: 'M12 5l-5 5 5 5', list: 'M4 5.5h12M4 10h12M4 14.5h12',
  next: 'M8 5l5 5-5 5', down: 'M5 8l5 5 5-5', move: 'M4 7.5h12M4 12.5h12', filter: 'M3 5h14M6 10h8M8.5 15h3', map: 'M4 3v14M4 6h5M4 14h5M12 4h5v4h-5zM12 12h5v4h-5z',
  book: 'M4 3.5h9a3 3 0 013 3v10H7a3 3 0 01-3-3zM4 13.5a3 3 0 013-3h9', chat: 'M4 4h12v9H9l-4 3.5V13H4z',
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
// Each step in the phone's history remembers where you came from, the side you were on and how far you had scrolled.
const seen = () => history.state || {};
const note = (patch) => history.replaceState({ ...seen(), ...patch }, '');
let arriving = null;
const go = (h) => {
  if (location.hash === h) return render();
  note({ top: app.querySelector('.scroll,.form')?.scrollTop || 0 });
  location.hash = h;
};
const visit = (h, extra = {}) => { arriving = { back: placeName(), ...extra }; go(h); };
const openCard = (id, side) => visit('#/card/' + M.resolve(id), side ? { side } : {});
const openPath = (id, side) => visit('#/path/' + M.resolve(id), { side });
function placeName() {
  const [, screen, id] = shown.split('/');
  if (screen === 'card') return M.anyCard(id).name;
  if (screen === 'path') return endText(id, sideNow(id));
  return shown === '#/log/done' ? 'Class saved' : 'My map';
}
const sideNow = (id) => seen().side || M.defaultSide(id);
const swap = (h) => { history.replaceState(null, '', h); render(); };

// ---------- The class being logged. Saved at every change, so a call or a locked phone loses nothing. ----------
let draft = null;
const emptyDraft = () => ({ date: M.today(), started: M.today(), tag: getMeta('lastTag') || 'Gi', topic: '', classId: null, entries: [], added: 0, q: '', text: '', keyPoint: false, more: [], tech: null, lastSaved: '', ms: 0 });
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

// ---------- Screen: My map ----------
const NO_FILTER = { type: '', kind: null, sort: 'type' };
let filter = { ...NO_FILTER };
let mapQ = '';
const TYPES = ['Position', 'Submission', 'Transition'];
const navBar = () => `<nav><button aria-current="page" data-act="home">${icon('map')}My map</button><button data-act="soon" data-v="The catalog comes in session 3. Until then, find its cards in Log class.">${icon('book')}Catalog</button><button class="log" data-act="log">Log class</button><button data-act="soon" data-v="Review comes in session 3. Your techniques are already being scheduled.">${icon('chat')}Review</button></nav>`;
function screenMap() {
  const n = M.counts();
  const going = draft && (draft.entries.length || draft.text || draft.tech) ? `<div class="box" style="margin-top:18px"><p>${draft.entries.length ? `Class in progress: ${plural(draft.entries.length, 'technique', 'techniques')} saved.` : 'You started logging a class.'}</p><div class="pair" style="gap:24px"><button class="link" data-act="log">Continue</button>${draft.entries.length ? '<button class="link" style="text-decoration:none" data-act="finish-open">Finish it</button>' : ''}</div></div>` : '';
  const install = installEvent ? '<div class="box" style="margin-top:18px"><p>Add the app to your home screen to open it without internet and keep your data safe.</p><button class="link" data-act="install">Add to home screen</button></div>' : '';
  const remind = M.needsBackup() ? '<div class="box" style="margin-top:18px"><p>You have changes that are not in a backup yet.</p><button class="link" data-act="backup">Save a backup</button></div>' : '';
  const head = `<div style="display:flex;justify-content:space-between;align-items:center"><h1>${n.techniques ? 'My map' : 'Start your map'}</h1><button class="link" data-act="backup">Backup</button></div>`;
  if (!n.techniques) {
    return `<div class="scroll">${head}<p style="margin-top:6px">Log a class to add your first techniques. They join your map here.</p>${pendingEdit()}${going}${install}<button class="make" style="margin-top:14px" data-act="new-card">${icon('plus')}New card, without logging a class</button></div>${navBar()}`;
  }
  return `<div class="scroll">${head}<p class="soft" style="margin-top:6px">${plural(n.techniques, 'technique', 'techniques')}, ${plural(n.classes, 'class', 'classes')}</p>${pendingEdit()}${going}${install}${remind}
    <div style="margin-top:16px">${sw([['paths', 'Connections'], ['list', 'Techniques']], mapView(), 'map-view')}</div>
    <div class="pair" style="margin-top:14px"><label class="search thin">${icon('search')}<input data-in="mapQ" type="search" aria-label="Search my map" placeholder="Search my map" value="${esc(mapQ)}" autocomplete="off" autocapitalize="off" autocorrect="off" enterkeyhint="search"></label><button class="filter" data-act="filter">${icon('filter')}Filter</button></div>
    <div id="maplist">${mapList()}</div><button class="make" style="margin-top:18px" data-act="new-card">${icon('plus')}New card</button></div>${navBar()}`;
}
const mapView = () => getMeta('mapView') || 'paths';
const kindName = (c) => c.kind || 'Other';
const filtered = () => M.liveCards().filter((c) => (!filter.type || c.type === filter.type) && (filter.kind === null || kindName(c) === filter.kind));
const sortKinds = (list) => [...new Set(list)].sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b));
function mapList() {
  const q = mapQ.trim();
  const found = q && new Set(M.search(q, (c) => M.inMap(c.id)).map((r) => r.c.id));
  const list = filtered().filter((c) => !q || found.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const on = filter.type ? `<div class="on"><span>Showing: ${esc(filter.type.toLowerCase())}s${filter.kind ? `, ${esc(filter.kind.toLowerCase())}` : ''}</span><button class="link" data-act="filter-clear">Show all</button></div>` : '';
  if (!list.length) return `${on}<p style="margin-top:22px">${q ? `Nothing called “${esc(q)}” in ${filter.type ? 'this part of your map' : 'your map'}.` : 'Nothing here.'}</p>${q ? `<button class="make" data-act="new-card" data-v="${esc(q)}">${icon('plus')}<span>Create “${esc(q)}” as a new card</span></button>` : ''}`;
  const show = mapView() === 'paths' ? pathBox : techRow;
  if (filter.sort !== 'type') return `${on}<div class="cards" style="margin-top:20px">${(filter.sort === 'za' ? list.reverse() : list).map((c) => show(c, true)).join('')}</div>`;
  return on + TYPES.map((t) => {
    const of = list.filter((c) => c.type === t);
    if (!of.length) return '';
    return `<h2 class="group">${t}s<span>${of.length}</span></h2>${sortKinds(of.map(kindName)).map((k) => `<h3 class="sub">${esc(k)}</h3><div class="cards">${of.filter((c) => kindName(c) === k).map((c) => show(c)).join('')}</div>`).join('')}`;
  }).join('');
}
const count = (n, way) => `${n} ${n === 1 ? 'way' : 'ways'} ${way}`;
// One card in Connections: the name opens the card, each half opens a path view.
function pathBox(c) {
  const half = (act, data, label, text, off) => `<button data-act="${act}" ${data} class="${off ? 'off' : ''}"><span><small>${esc(label)}</small>${text}</span>${icon('next')}</button>`;
  const halves = c.type === 'Transition'
    ? [['from', 'From'], ['to', 'To']].map(([end, label]) => (M.inMap(c[end])
      ? half('path', `data-v="${c[end]}" data-side="${c[end + 'Side']}"`, label, `<b>${esc(endText(c[end], c[end + 'Side']))}</b>`)
      : half('card', `data-v="${c.id}"`, label, c[end] ? `${esc(M.anyCard(c[end]).name)}: not in your map` : 'Not set', true)))
    : [1, 2].map((side) => {
      const w = M.ways(c.id, side);
      const text = [w.in.length && count(w.in.length, 'in'), w.out.length && count(w.out.length, 'out')].filter(Boolean).map((t) => `<b>${t}</b>`).join('');
      return half('path', `data-v="${c.id}" data-side="${side}"`, M.sideName(c, side), text || 'No paths yet', !text);
    });
  return `<div class="pbox"><button class="name" data-act="card" data-v="${c.id}">${esc(c.name)}</button><div class="halves">${halves.join('')}</div></div>`;
}
function techRow(c, flat) {
  const plain = (id) => (id ? M.anyCard(id).name : '?');
  const sub = c.type === 'Transition' ? `${plain(c.from)} → ${plain(c.to)}${M.isConnected(c) ? '' : ', not connected yet'}` : c.type === 'Submission' ? c.target || (flat ? c.type : '') : flat ? c.kind || c.type : '';
  return `<button class="tech" data-act="card" data-v="${c.id}"><span><b>${esc(c.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${icon('next')}</button>`;
}

// ---------- Screen: filter and sort ----------
function screenFilter() {
  const chips = (list, cur, act) => `<div class="chips">${list.map(([v, t]) => `<button data-act="${act}" data-v="${esc(v)}" aria-pressed="${v === cur}">${esc(t)}</button>`).join('')}</div>`;
  const of = M.liveCards().filter((c) => c.type === filter.type);
  const kinds = sortKinds(of.map(kindName)).map((k) => [k, `${k} (${of.filter((c) => kindName(c) === k).length})`]);
  const title = { Position: 'Family', Submission: 'Type of submission', Transition: 'Kind of transition' }[filter.type];
  return `<button class="dim" data-act="back" aria-label="Close the filter"></button><div class="scroll sheet"><div style="display:flex;align-items:center;justify-content:space-between"><h2 style="font-size:24px">Filter and sort</h2><button class="link" data-act="filter-clear">Clear</button></div>
    <h3>Type</h3>${chips([['', 'All'], ...TYPES.map((t) => [t, t])], filter.type, 'filter-type')}
    ${filter.type ? `<h3>${title}</h3>${chips([['*', 'All'], ...kinds], filter.kind ?? '*', 'filter-kind')}` : ''}
    <h3>Sort</h3>${chips([['type', 'By type'], ['az', 'A to Z'], ['za', 'Z to A']], filter.sort, 'filter-sort')}
    <button class="main" style="margin-top:28px;flex:none" data-act="back">Show ${plural(filtered().length, 'technique', 'techniques')}</button></div>`;
}

// ---------- Screen: path view, one side of a position or submission ----------
const backButton = () => `<button class="tool" data-act="return">${icon('back')}<span class="cut">${esc(seen().back || 'My map')}</span></button>`;
const nameSide = (c, side) => `${esc(c.name)} <span>(${esc(M.sideName(c, side).toLowerCase())})</span>`;
function wayTree(list, end, inward, here = '') {
  const leaf = (g) => `<div class="to"><div class="leaf"><button data-act="path" data-v="${g.id}" data-side="${g.side}"><span><b>${esc(g.card.name)}</b> (${esc(M.sideName(g.card, g.side).toLowerCase())})</span>${icon('next')}</button>${g.rows.map((t) => `<button data-act="card" data-v="${t.id}"><span>${esc(t.name)}</span>${t.kind && t.kind !== 'Entry' ? `<small>${esc(t.kind)}</small>` : ''}</button>`).join('')}</div></div>`;
  return `<div class="tree ink ${inward ? 'in' : ''}">${M.groupWays(list, end).map(leaf).join('')}${here}</div>`;
}
function screenPath(id) {
  const c = M.anyCard(id), side = sideNow(id), w = M.ways(id, side);
  const key = M.detailsOf(id, side, M.defaultVariation(id)).find((d) => d.key);
  const here = `<div class="here">${nameSide(c, side)}</div>`;
  return `<div class="top" style="padding-left:12px">${backButton()}<button class="icon" data-act="map-search" aria-label="Search the map">${icon('search')}</button></div>
    <div class="scroll" style="padding-top:0"><button class="row2" data-act="card" data-v="${c.id}" data-side="${side}"><h1>${esc(c.name)}</h1><span class="link">Open card</span></button>
    <div style="margin-top:8px">${sw([[1, c.side1], [2, c.side2]], side, 'see-side')}</div>
    ${key ? `<p style="margin-top:12px;line-height:1.45"><mark class="out">${esc(key.text)}</mark></p>` : ''}
    ${w.in.length ? `<h2 class="way">${count(w.in.length, 'in')}</h2>${wayTree(w.in, 'from', true, here)}` : `<h2 class="way none">No ways in yet</h2>${here}`}
    ${w.out.length ? `<h2 class="way">${count(w.out.length, 'out')}</h2>${wayTree(w.out, 'to')}` : '<h2 class="way none">No ways out yet</h2>'}</div>${navBar()}`;
}

// ---------- Screen: technique card ----------
const ARROW = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 8h12M9 4l4 4-4 4"/></svg>';
const you = (d) => { const at = M.detailDate(d); return at ? `You, ${niceDate(at, { day: 'numeric', month: 'short' })}` : 'You'; };
const safeLink = (s) => { try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };
function strip(c, side, act = 'card', ends2 = {}) {
  const mid = `<div class="now"><small>This card</small><b>${esc(c.name)}</b></div>`;
  let ends;
  if (c.type === 'Transition') {
    ends = [['Before', 'from'], ['After', 'to']].map(([label, end]) => {
      if (ends2[end]) return `<div class="none"><small>${label}</small><b>${esc(ends2[end].name || M.anyCard(c[end]).name)}</b>added when you save</div>`;
      const s = c[end + 'Side'], e = c[end] && M.anyCard(c[end]);
      if (!e) return `<div class="none"><small>${label}</small>Not set</div>`;
      if (!M.inMap(c[end])) return `<div class="none"><small>${label}</small><b>${esc(e.name)}</b>not in your map</div>`;
      return `<button data-act="${act}" data-v="${c[end]}" data-side="${s}"><small>${label}</small><b>${esc(e.name)}</b><span>${esc(M.sideName(e, s).toLowerCase())}</span></button>`;
    });
  } else {
    const w = M.ways(c.id, side);
    ends = [['Before', 'in'], ['After', 'out']].map(([label, way]) => (w[way].length
      ? `<button data-act="see-list" data-v="${way}" aria-expanded="${seen().list === way}"><small>${label}</small><b>${count(w[way].length, way)}</b></button>`
      : `<div class="none"><small>${label}</small>No ways ${way} yet</div>`));
  }
  return `<div class="strip">${ends[0]}${ARROW}${mid}${ARROW}${ends[1]}</div>`;
}
function wayList(c, side, act = 'card') {
  const way = seen().list, list = way ? M.ways(c.id, side)[way] : [];
  if (!list.length) return '';
  const [end, word] = way === 'in' ? ['from', 'From'] : ['to', 'To'];
  return `<div class="ways">${list.map((t) => `<button data-act="${act}" data-v="${t.id}"><span><b>${esc(t.name)}</b><small>${word} ${esc(M.anyCard(t[end]).name.toLowerCase())}</small></span>${icon('next')}</button>`).join('')}</div>`;
}
const variationNow = (id) => (M.variationsOf(id).some((v) => v.id === seen().variation) ? seen().variation : M.defaultVariation(id));
function screenCard(id) {
  const c = M.anyCard(id), tr = c.type === 'Transition', side = sideNow(id);
  const vars = M.variationsOf(id);
  const variation = variationNow(id);
  const details = M.detailsOf(id, side, variation), key = details.find((d) => d.key), rest = details.filter((d) => d !== key);
  const steps = M.stepsOf(id, side, variation), video = M.videoOf(id, side, variation), link = video && safeLink(video.link);
  const also = tr && M.isConnected(c) ? M.ways(c.from, c.fromSide).out.filter((t) => t.id !== c.id) : [];
  const missing = tr ? [...new Set([c.from, c.to])].filter((e) => e && !M.inMap(e)) : [];
  const kind = [c.kind || c.type, c.target, tagText(c.tag)].filter(Boolean).join(', ').toLowerCase().replace(/^./, (x) => x.toUpperCase());
  const sides = sw([[1, c.side1], [2, c.side2]], side, 'see-side');
  const path = !tr || M.inMap(c.from) ? `<button class="link start" data-act="path" data-v="${tr ? c.from : c.id}" data-side="${tr ? c.fromSide : side}">Open path view</button>` : '';
  const yt = link && /(^|\.)(youtube\.com|youtu\.be)$/.test(link.hostname);
  return `<div class="top" style="padding-left:12px">${backButton()}<button class="tool" style="font-weight:600;padding:0 10px" data-act="edit" data-v="${id}">Edit</button></div>${edit?.id === id && edit.changed ? `<div style="flex:none;padding:0 20px">${pendingEdit()}</div>` : ''}
    <div class="scroll card" style="padding-top:2px"><h1>${esc(c.name)}</h1><p class="soft" style="font-size:16px;margin-top:5px">${esc(kind)}</p>
    ${tr ? '' : sides}${strip(c, side)}${tr ? '' : wayList(c, side)}
    ${missing.map((e) => `<div class="box"><p>${esc(M.anyCard(e).name)} is not in your map, so this card is not in the path view yet.</p><button class="link" data-act="add-missing" data-v="${e}">Add ${esc(M.anyCard(e).name)}</button></div>`).join('')}
    ${path}
    ${vars.length > 1 ? `<div class="chips">${vars.map((v) => `<button data-act="see-variation" data-v="${v.id}" aria-pressed="${v.id === variation}">${esc(v.name)}</button>`).join('')}<button class="plus" data-act="add-variation" data-v="${id}" aria-label="Add a variation">${icon('plus')}</button></div>` : `<button class="tool soft start" style="margin-top:0" data-act="add-variation" data-v="${id}">${icon('plus')}Add a variation</button>`}
    ${tr ? sides : ''}
    ${key ? `<section><p class="keylabel">${icon('star', 'var(--mark)')}Key point${M.isMine(key) ? `<span class="mine">${you(key)}</span>` : ''}</p><p class="key ${M.isMine(key) ? 'mine' : ''}"><mark class="out">${esc(key.text)}</mark></p></section>` : ''}
    ${rest.length ? `<section><h2>Details</h2>${rest.map((d) => `<p class="item ${M.isMine(d) ? 'mine' : ''}">${M.isMine(d) ? `<small>${you(d)}</small>` : ''}${esc(d.text)}</p>`).join('')}</section>` : ''}
    ${details.length ? `<button class="make" data-act="add-detail" data-v="${id}">${icon('plus')}Add a detail</button>` : ''}
    ${link ? `<section><h2>Video</h2><a class="video" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer"><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14" fill="#1E2430"/><path d="M11 8.5v11l9-5.5z" fill="#fff"/></svg><span><b>Watch the full movement</b><small>${video.creator ? `By ${esc(video.creator)}. ` : ''}Opens ${yt ? 'YouTube' : esc(link.hostname)}, needs internet</small></span></a></section>` : ''}
    ${steps.length ? `<section><h2>Steps</h2><ol>${steps.map((s) => `<li>${esc(s.text)}</li>`).join('')}</ol></section>` : ''}
    ${details.length || link || steps.length ? '' : '<p class="soft" style="margin-top:24px">Nothing on this side yet. Tap Edit to add something.</p>'}
    ${also.length ? `<section><h2>Also from ${esc(endText(c.from, c.fromSide).replace(/^./, (x) => x.toLowerCase()))}</h2>${also.map((t) => `<button class="next" data-act="card" data-v="${t.id}"><span>${esc(t.name)}</span>${icon('next')}</button>`).join('')}</section>` : ''}
    <section><h2>My notes</h2>${c.notes ? `<p class="mine" style="white-space:pre-wrap">${esc(c.notes)}</p>` : `<button class="make" data-act="add-note" data-v="${id}">${icon('plus')}Add a note</button>`}</section></div>`;
}

// ---------- Screen: card editor. Works on a copy, saved on the phone at every change, like the class log. ----------
let edit = null;
let returning = null; // what the card shows after the editor: the same side and variation
let jump = ''; // the part of the screen to show first
const keepEdit = (changed = true) => {
  if (changed) edit.changed = true;
  if (changed && undoEdit) { undoEdit = null; toastEl.hidden = true; } // Undo is for the last thing you did only
  return setMeta('edit', edit).catch(saveFailed);
};
const dropEdit = () => { edit = null; return setMeta('edit', null); };
const editName = () => edit.card.name.trim() || 'a new card';
function pendingEdit() {
  if (!edit?.changed) return '';
  return `<div class="box" style="margin:10px 0 8px"><p>Your changes to <b>${esc(editName())}</b> are not saved yet.</p><div class="pair" style="gap:24px"><button class="link" data-act="ed-resume">Continue</button><button class="tool" data-act="ed-discard">Discard them</button></div></div>`;
}
const atSlot = (x) => x.side === edit.side && x.variation === edit.variation;
const field = (label, input) => `<label class="fld">${label}${input}</label>`;
const textBox = (key, value, more = '') => `<input class="field" data-ed="${key}" value="${esc(value)}" enterkeyhint="done" ${more}>`;
function pickBox(f, label) {
  const c = edit.card, open = edit.open === f, list = M.valuesFor(c.type, f);
  const own = c[f] && !list.includes(c[f]) ? c[f] : '';
  return `<div class="fld">${label}<button class="field pick" data-act="ed-open" data-v="${f}" aria-expanded="${open}"><span class="${c[f] ? '' : 'soft'}">${esc(c[f] || 'Choose')}</span>${icon('down')}</button>
    ${open ? `<div class="chips">${list.map((v) => `<button data-act="ed-value" data-f="${f}" data-v="${esc(v)}" aria-pressed="${v === c[f]}">${esc(v)}</button>`).join('')}</div>${textBox(f, own, 'placeholder="Or write your own" aria-label="Write your own"')}` : ''}</div>`;
}
function endBox(end, label) {
  const n = edit.ends[end], c = edit.card;
  const text = n?.create ? endLabel(n) : c[end] ? endText(c[end], c[end + 'Side']) : '';
  const wait = n ? 'Not in your map yet. It is added when you save.' : c[end] && !M.inMap(c[end]) ? 'Not in your map, so this card is not connected.' : '';
  return `<div class="fld">${label}<button class="field pick" data-act="ed-end" data-v="${end}"><span class="${text ? '' : 'soft'}">${esc(text || 'Choose')}</span>${icon('down')}</button>${wait ? `<small>${wait}</small>` : ''}</div>`;
}
function edLine(x, i) {
  const step = i !== null, mine = !step && (x.entryId || x.own || (x.was !== undefined && x.text.trim() !== x.was));
  const lead = step ? `<b class="num">${i || ''}</b>` : `<button class="icon" data-act="ed-star" data-v="${x.id}" aria-pressed="${x.key}" aria-label="Key point">${icon('star', x.key ? 'var(--mark)' : 'none')}</button>`;
  if (x.deleted) return `<li data-id="${x.id}"><s class="soft grow">${esc(x.text)}</s><button class="link" data-act="ed-undelete" data-v="${x.id}">Undo</button></li>`;
  if (edit.editing === x.id) {
    return `<li data-id="${x.id}" id="at-line" class="open"><textarea class="small" data-ed="line" data-id="${x.id}" aria-label="${step ? 'Step' : 'Detail'}" placeholder="${step ? 'One short step' : 'One thing to remember'}" autocapitalize="sentences">${esc(x.text)}</textarea><div class="tools"><button class="tool" data-act="ed-delete" data-v="${x.id}">${icon('close')}Delete</button><button class="link" data-act="ed-done">Done</button></div></li>`;
  }
  return `<li data-id="${x.id}">${lead}<button class="grow ${mine ? 'mine' : ''}" data-act="ed-line" data-v="${x.id}">${esc(x.text)}</button><button class="icon grip" data-drag aria-label="Move. Use the arrow keys or drag">${icon('move')}</button></li>`;
}
function videoBoxes(variation, label = '') {
  const v = E.videoAt(edit, edit.side, variation) || { link: '', creator: '' }, at = `data-at="${variation || ''}"`;
  return `${label}${field('Link', `<input class="field" type="url" inputmode="url" data-ed="link" ${at} value="${esc(v.link)}" autocapitalize="off" autocomplete="off" enterkeyhint="done">`)}${field('Creator (for credit)', textBox('creator', v.creator, at))}`;
}
function screenEdit() {
  const c = edit.card, tr = c.type === 'Transition', vars = edit.variations, many = vars.length > 0;
  const top = `<div class="top ed"><button class="tool" data-act="ed-cancel">Cancel</button><b>${edit.id ? 'Edit card' : 'New card'}</b><button class="save" data-act="ed-save">Save</button></div>
    ${edit.leaving ? `<div class="box" style="margin:8px 20px 0;flex:none"><p>Leave without saving your changes to ${esc(editName())}?</p><div style="display:flex;gap:24px"><button class="link" data-act="ed-discard">Leave</button><button class="tool" data-act="ed-stay">Keep editing</button></div></div>` : ''}`;
  const name = field('Name', textBox('name', c.name));
  const type = edit.id || edit.copyOf ? '' : `<div class="fld">What is it?${sw(TYPES.map((t) => [t, t]), c.type, 'ed-type')}</div>`;
  if (!c.type) return `${top}<div class="scroll edit">${name}${type}</div>`;
  const sides = sw([[1, c.side1.trim() || M.SIDES[c.type][0]], [2, c.side2.trim() || M.SIDES[c.type][1]]], edit.side, 'ed-side');
  const rename = edit.open === 'sides' ? `<div class="pair">${field('First side', textBox('side1', c.side1))}${field('Second side', textBox('side2', c.side2))}</div><small>The first side is always the top or the attack.</small>` : '<button class="tool soft start" data-act="ed-open" data-v="sides">Rename the sides</button>';
  const notes = `<section id="at-notes"><h2>My notes</h2><textarea class="small" data-ed="notes" aria-label="My notes" placeholder="Anything else, in your own words" autocapitalize="sentences">${esc(c.notes)}</textarea></section>`;
  const fields = `${name}${type}<div class="fld">Works in${sw([['Gi', 'Gi'], ['No-gi', 'No-gi'], ['Both', 'Both']], c.tag, 'ed-tag')}</div>
    ${pickBox('kind', c.type === 'Position' ? 'Family' : 'Type')}${c.type === 'Submission' ? pickBox('target', 'Target area') : ''}${tr ? endBox('from', 'From') + endBox('to', 'To') : ''}`;
  const details = edit.details.filter(atSlot), steps = edit.steps.filter(atSlot);
  let n = 0;
  const moves = edit.sure ? M.movesOf(edit.id).length : 0;
  const now = vars.find((v) => v.id === edit.variation);
  const original = edit.copyOf && M.anyCard(edit.copyOf);
  return `${top}<div class="scroll edit">
    ${edit.id ? `<div>${strip({ ...c, id: edit.id }, edit.side, 'ed-go', edit.ends)}${tr ? '' : wayList({ id: edit.id }, edit.side, 'ed-go')}<small style="margin-top:8px">${tr ? 'Tap Before or After to save this card and edit that one.' : 'Tap Before or After to pick a card. This one is saved first.'}</small></div>` : ''}
    ${original ? `<div class="box"><p>This is a copy of ${esc(original.name)}. The original stays as it is.${tr ? ' If this is only a slightly different way of doing it, a variation inside the original fits better.' : ''}</p></div>` : ''}
    ${many ? '<hr><div><h2>Whole card</h2><small>The same for every variation.</small></div>' : ''}${fields}
    ${many ? `${rename}${notes}<hr><div id="at-variations"><h2>Variations</h2><small>Pick one. Everything below belongs to that variation only.</small></div>
    <div class="chips">${vars.map((v) => `<button data-act="ed-variation" data-v="${v.id}" aria-pressed="${v.id === edit.variation}">${esc(v.name)}</button>`).join('')}<button class="plus" data-act="ed-add-variation" aria-label="Add a variation">${icon('plus')}</button></div>
    ${field('Name of this variation', textBox('varName', now.name))}` : `<button class="make" data-act="ed-add-variation">${icon('plus')}Add a variation</button>`}
    ${sides}${many ? '' : rename}
    <section><h2>Details</h2><small>Tap a line to change or delete it. Star the one key point; the old one stays in the list.</small><ul data-list="details">${details.map((x) => edLine(x, null)).join('')}</ul><button class="make" data-act="ed-add" data-v="details">${icon('plus')}Add a detail</button></section>
    <section><h2>Video</h2>${many ? `<small>Leave it empty to show the whole card’s video.</small>${videoBoxes(edit.variation)}${videoBoxes(null, '<b style="margin-top:10px">Video for the whole card</b>')}` : videoBoxes(null)}</section>
    <section><h2>Steps</h2><ul data-list="steps">${steps.map((x) => edLine(x, x.deleted ? 0 : ++n)).join('')}</ul><button class="make" data-act="ed-add" data-v="steps">${icon('plus')}Add a step</button></section>
    ${many ? `<button class="tool red start" data-act="ed-del-variation">Delete ${esc(now.name)}</button>` : notes}
    ${edit.id ? `<div class="end2">${edit.sure ? `<div class="box" id="at-sure"><p>Delete <b>${esc(c.name)}</b>? ${moves ? `${plural(moves, 'move uses', 'moves use')} this card. ${moves === 1 ? 'It stays' : 'They stay'} in your map, not connected, until you add it again.` : 'It leaves your map.'}</p><div class="pair" style="gap:24px"><button class="tool red" data-act="ed-delete-card">Delete card</button><button class="tool" data-act="ed-unsure">Keep it</button></div></div>` : '<button class="tool" style="font-weight:600" data-act="ed-duplicate">Duplicate card</button><button class="tool red" data-act="ed-sure">Delete card</button>'}</div>` : ''}</div>`;
}
const edFind = (id) => [...edit.details, ...edit.steps].find((x) => x.id === id);
// Closes the open line. A new one left empty disappears; an old one left empty keeps its text.
function settle() {
  const x = edit.editing && edFind(edit.editing);
  edit.editing = null;
  if (x && !x.text.trim()) { if (x.was !== undefined) x.text = x.was; else { edit.details = edit.details.filter((y) => y !== x); edit.steps = edit.steps.filter((y) => y !== x); } }
}
const redraw = (changed = true) => { keepEdit(changed); render(); };
function startEdit(id, side, variation) {
  if (edit?.changed && edit.id !== id) {
    setTimeout(toast, 200, `Save or cancel your changes to ${editName()} first.`);
    edit.origin = null;
    visit('#/edit');
    return false;
  }
  if (!edit?.changed) edit = E.openEdit(id);
  edit.side = side || edit.side;
  if (edit.variations.some((v) => v.id === variation)) edit.variation = variation;
  Object.assign(edit, { origin: id, leaving: false, sure: false });
  keepEdit(false);
  visit('#/edit');
  return true;
}
function addLine(list) {
  settle();
  const x = { id: E.tempId(edit), side: edit.side, variation: edit.variation, text: '', key: false, own: true, entryId: null, placed: false, catalogLine: null };
  if (list === 'details') edit.details.unshift(x); else edit.steps.push(x); // your newest detail goes on top
  edit.editing = x.id;
  jump = 'at-line';
}
function addVariation() {
  settle();
  const r = E.addVariation(edit);
  jump = 'at-variations';
  setTimeout(toast, 200, `${r.name} starts as a copy of ${r.from}. Change only what is different.`);
}
async function saveEdit() {
  settle();
  const p = E.problem(edit);
  if (p) { render(); toast(p); return null; }
  const id = edit.changed ? await E.saveEdit(edit) : edit.id;
  return id;
}
// After saving or deleting, the editor leaves the phone's history, so Back never returns to it.
function showCard(id) { history.replaceState({ back: seen().back }, '', '#/card/' + id); render(); }
function editInput(el) {
  const k = el.dataset.ed, v = el.value;
  if (k === 'line') edFind(el.dataset.id).text = v;
  else if (k === 'varName') edit.variations.find((x) => x.id === edit.variation).name = v;
  else if (k === 'link' || k === 'creator') {
    const at = el.dataset.at || null;
    let x = E.videoAt(edit, edit.side, at);
    if (!x) edit.videos.push(x = { id: E.tempId(edit), side: edit.side, variation: at, link: '', creator: '' });
    x[k] = v;
  } else edit.card[k] = v;
  keepEdit();
}
// The order on the screen becomes the order of the list.
function takeOrder(ul) {
  const list = ul.dataset.list, ids = [...ul.children].map((li) => li.dataset.id);
  if (ids.join() === edit[list].filter(atSlot).map((x) => x.id).join()) return;
  edit[list] = [...edit[list].filter((x) => !atSlot(x)), ...ids.map(edFind)];
  if (list === 'details') edit.moved[`${edit.side}|${edit.variation || ''}`] = true;
  redraw();
}
document.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('[data-drag]');
  if (!grip || e.button) return;
  const li = grip.closest('li'), ul = li.parentElement, box = ul.closest('.scroll'), grab = e.clientY - li.getBoundingClientRect().top;
  let y = e.clientY, going = true;
  grip.setPointerCapture(e.pointerId);
  li.classList.add('drag');
  const place = () => {
    li.style.transform = '';
    const r = li.getBoundingClientRect(), top = y - grab, mid = top + r.height / 2;
    const up = li.previousElementSibling, down = li.nextElementSibling;
    const half = (x) => { const q = x.getBoundingClientRect(); return q.top + q.height / 2; };
    // The neighbor moves, not this line: moving this one would let go of the finger.
    if (up && mid < half(up)) { li.after(up); return place(); }
    if (down && mid > half(down)) { li.before(down); return place(); }
    li.style.transform = `translateY(${top - r.top}px)`;
  };
  const scroll = () => {
    if (!going) return;
    const r = box.getBoundingClientRect(), by = y < r.top + 60 ? -8 : y > r.bottom - 60 ? 8 : 0;
    if (by) { box.scrollTop += by; place(); }
    requestAnimationFrame(scroll);
  };
  const move = (m) => { y = m.clientY; place(); };
  const end = () => {
    going = false;
    grip.removeEventListener('pointermove', move);
    li.style.transform = ''; li.classList.remove('drag');
    if (ul.isConnected && edit) takeOrder(ul);
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('lostpointercapture', end, { once: true });
  requestAnimationFrame(scroll);
});
document.addEventListener('keydown', (e) => {
  const grip = e.target.closest?.('[data-drag]'), way = { ArrowUp: 'previousElementSibling', ArrowDown: 'nextElementSibling' }[e.key];
  if (!grip || !way) return;
  e.preventDefault();
  const li = grip.closest('li'), other = li[way], id = li.dataset.id;
  if (!other) return;
  if (e.key === 'ArrowUp') li.after(other); else li.before(other);
  takeOrder(li.parentElement);
  app.querySelector(`li[data-id="${id}"] [data-drag]`)?.focus();
});

// ---------- Screen: Log class, find the technique ----------
function screenFind() {
  const classLine = `<div class="top" style="padding:0 20px"><label class="date"><span>${esc(niceDate(draft.date))}</span>${icon('edit')}<input type="date" data-date aria-label="Date of the class" value="${draft.date}" max="${M.today()}"></label>${sw([['Gi', 'Gi'], ['No-gi', 'No-gi']], draft.tag, 'tag', 'small')}</div>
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
  if (!t.create) t.variation = M.liveVariation(t.ref, t.variation); // it may have been deleted in the editor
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
  return { id: d.id, text: e.text ?? d.text, deleted: e.deleted, date: M.detailDate(d), mine: M.isMine(d) || (e.text ?? d.text) !== d.text, key: !newKey() && (star === undefined ? d.key : star === d.id) };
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
  const trees = [...starts.values()].map((s) => `<p style="margin-top:28px;font-size:20px">${two(s.c.from, s.c.fromSide)}</p><div class="tree">${[...s.ends.values()].map((x) => `<div class="to"><div class="leaf"><p>${two(x.c.to, x.c.toSide)}</p>${[...x.rows.values()].map((r) => `<button class="mine" data-act="card" data-v="${r.c.id}"><span>${esc(r.c.name)}</span><small>${r.isNew ? 'New' : 'Updated'}</small></button>`).join('')}</div></div>`).join('')}</div>`).join('');
  const newOut = new Set(linked.filter(({ e }) => e.isNew).map(({ c }) => c.id)).size;
  const first = starts.size === 1 && [...starts.values()][0].c;
  const words = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  const lead = first && newOut ? `${words[newOut] || newOut} new ${newOut === 1 ? 'way' : 'ways'} out of ${M.anyCard(first.from).name.toLowerCase()}.` : `${plural(es.length, 'technique', 'techniques')} logged.`;
  const n = M.counts();
  return `<div class="scroll" style="padding-top:36px"><h1>Class saved</h1><p class="soft" style="margin-top:6px">${esc(lead)}</p>${trees}
  ${rest.length ? `<h3 class="sub" style="margin-top:26px">${linked.length ? 'Also logged' : 'In your map'}</h3>${rest.map(({ e, c }) => `<button class="tech" data-act="card" data-v="${c.id}"><span><b>${esc(c.name)}</b><small>${esc(c.type)}, ${e.isNew ? 'new' : 'updated'}${M.isConnected(c) ? '' : ', not connected yet'}</small></span>${icon('next')}</button>`).join('')}` : ''}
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
  '#/log/detail': screenDetail, '#/log/done': screenDone, '#/backup': screenBackup, '#/filter': screenFilter,
  '#/edit': screenEdit, '#/edit/from': () => screenEnd('from'), '#/edit/to': () => screenEnd('to'),
};
// Cards and paths have the card's ID in their address.
function screenAt(h) {
  const [, name, id] = h.split('/');
  if (name === 'card' && M.inMap(id)) return () => screenCard(id);
  if (name === 'path' && M.inMap(id) && M.anyCard(id).type !== 'Transition') return () => screenPath(id);
  return SCREENS[h];
}
let shown = '';
function render() {
  let h = location.hash || '#/';
  const back = returning && h === '#/card/' + returning.card ? returning : null;
  if (back) { returning = null; note({ side: back.side, variation: back.variation }); }
  if (arriving) { history.replaceState(arriving, ''); arriving = null; }
  if (!screenAt(h) || (h.startsWith('#/edit') && !edit)) h = '#/';
  if (h.startsWith('#/log') && h !== '#/log/done' && !draft) h = '#/';
  if (h === '#/log/detail' && !draft.tech) h = '#/log';
  if (['#/log/new', '#/log/from', '#/log/to'].includes(h) && !draft.newCard) h = '#/log';
  if (h === '#/log/done' && !last) h = '#/';
  if ((location.hash || '#/') !== h) history.replaceState(null, '', h);
  const same = shown === h;
  const box = app.querySelector('.scroll,.form');
  const top = same && box ? box.scrollTop : seen().top || 0;
  if (!same) { endQ = ''; sure = false; if (h !== '#/backup') pending = null; }
  app.innerHTML = screenAt(h)();
  shown = h;
  const now = app.querySelector('.scroll,.form');
  if (now) now.scrollTop = top;
  if (jump) { document.getElementById(jump)?.scrollIntoView({ block: jump === 'at-variations' ? 'start' : 'center' }); jump = ''; }
  // Nothing here puts the cursor in a text box: the keyboard opens only when you tap one.
  if (!same) { toastEl.hidden = true; offerUpdate(); }
  if (back?.said) toast(back.said);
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

let undoEdit = null; // the card before a variation was deleted
let deleted = null; // the last card deleted, for Undo

// ---------- What each button does ----------
const DO = {
  home: () => go('#/'), back: () => history.back(), log: startLog, backup: () => go('#/backup'),
  soon: (v) => toast(v),
  return: () => (seen().back ? history.back() : go('#/')),
  card: (v, d) => openCard(v, +d.side || 0), path: (v, d) => openPath(v, +d.side),
  'see-side': (v) => { note({ side: +v, list: null }); render(); },
  'see-variation': (v) => { note({ variation: v }); render(); },
  'see-list': (v) => { note({ list: seen().list === v ? null : v }); render(); },
  'add-missing': async (v) => { const { name } = M.anyCard(v); await M.addMissing(v); render(); toast(`${name} is in your map now.`); },
  edit: (v) => startEdit(v, sideNow(v), variationNow(v)),
  'add-detail': (v) => { if (startEdit(v, sideNow(v), variationNow(v))) { addLine('details'); keepEdit(false); } },
  'add-variation': (v) => { if (startEdit(v, sideNow(v), variationNow(v))) { addVariation(); keepEdit(); } },
  'add-note': (v) => { if (startEdit(v, sideNow(v), variationNow(v))) jump = 'at-notes'; },
  'new-card': (v) => {
    if (edit?.changed) return startEdit(null);
    edit = E.newEdit((v || '').replace(/^./, (x) => x.toUpperCase()));
    keepEdit();
    visit('#/edit');
  },
  'ed-resume': () => { Object.assign(edit, { origin: shown === '#/card/' + edit.id ? edit.id : null, leaving: false, sure: false }); visit('#/edit'); },
  'ed-discard': async () => { const inside = shown === '#/edit'; await dropEdit(); if (inside && seen().back) history.back(); else render(); },
  'ed-cancel': () => {
    if (edit.changed) { edit.leaving = true; return render(); }
    return DO['ed-discard']();
  },
  'ed-stay': () => { edit.leaving = false; render(); },
  'ed-save': async () => {
    const id = await saveEdit();
    if (!id) return;
    const { origin, changed } = edit;
    returning = { card: id, side: edit.side, variation: edit.saved || edit.variation, said: changed ? 'Saved.' : '' };
    if (!edit.id) mapQ = '';
    await dropEdit();
    if (origin === id) history.back(); else showCard(id);
  },
  'ed-go': async (v, d) => {
    const saved = edit.changed, name = editName();
    if (!await saveEdit()) return;
    const next = M.resolve(v);
    edit = { ...E.openEdit(next), origin: null };
    edit.side = +d.side || M.defaultSide(next);
    await keepEdit(false);
    note({ list: null, back: name });
    shown = ''; note({ top: 0 });
    render();
    if (saved) toast(`${name} saved.`);
  },
  'ed-type': (v) => { Object.assign(edit.card, { type: v, kind: '', target: '', side1: M.SIDES[v][0], side2: M.SIDES[v][1], from: null, to: null }); edit.ends = {}; redraw(); },
  'ed-tag': (v) => { edit.card.tag = v; redraw(); },
  'ed-open': (v) => { edit.open = edit.open === v ? null : v; redraw(false); },
  'ed-value': (v, d) => { edit.card[d.f] = edit.card[d.f] === v ? '' : v; edit.open = null; redraw(); },
  'ed-end': (v) => go('#/edit/' + v),
  'ed-side': (v) => { settle(); edit.side = +v; note({ list: null }); redraw(false); },
  'ed-variation': (v) => { settle(); edit.variation = v; redraw(false); },
  'ed-add-variation': () => { addVariation(); redraw(); },
  'ed-del-variation': () => {
    settle();
    const before = structuredClone(edit);
    const { name } = edit.variations.find((x) => x.id === edit.variation);
    E.removeVariation(edit, edit.variation);
    jump = edit.variations.length ? 'at-variations' : '';
    redraw();
    undoEdit = before;
    toast(`${name} deleted.`, ['Undo', 'ed-undo']);
  },
  'ed-undo': () => { if (edit && undoEdit) { edit = undoEdit; redraw(); } },
  'ed-add': (v) => { addLine(v); redraw(false); },
  'ed-line': (v) => { settle(); edit.editing = v; redraw(false); },
  'ed-done': () => { settle(); redraw(false); },
  'ed-star': (v) => { settle(); const x = edFind(v), on = !x.key; edit.details.filter(atSlot).forEach((y) => { y.key = on && y === x; }); redraw(); },
  'ed-delete': (v) => {
    const x = edFind(v);
    if (x.was === undefined) { x.text = ''; settle(); } else { x.text = x.text.trim() ? x.text : x.was; x.deleted = true; x.key = false; edit.editing = null; }
    redraw();
  },
  'ed-undelete': (v) => { edFind(v).deleted = false; redraw(); },
  'ed-sure': () => { edit.sure = true; jump = 'at-sure'; render(); },
  'ed-unsure': () => { edit.sure = false; render(); },
  'ed-duplicate': async () => {
    const id = await saveEdit();
    if (!id) return;
    const { name } = mem.cards.get(id);
    edit = { ...E.duplicate(id), origin: null };
    await keepEdit();
    shown = ''; note({ top: 0, back: name });
    render();
  },
  'ed-delete-card': async () => {
    const { id } = edit, { name } = mem.cards.get(id);
    await M.deleteCard(id);
    await dropEdit();
    history.replaceState(null, '', '#/');
    render();
    deleted = id;
    toast(`${name} deleted.`, ['Undo', 'undelete-card']);
  },
  'undelete-card': async () => { await M.addMissing(deleted); toastEl.hidden = true; render(); },
  'map-view': async (v) => { await setMeta('mapView', v); render(); },
  'map-search': () => { mapQ = ''; filter = { ...NO_FILTER }; go('#/'); },
  filter: () => visit('#/filter'),
  'filter-type': (v) => { filter = { ...filter, type: v, kind: null }; render(); },
  'filter-kind': (v) => { filter.kind = v === '*' ? null : v; render(); },
  'filter-sort': (v) => { filter.sort = v; render(); },
  'filter-clear': () => { filter = { ...NO_FILTER }; render(); },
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
    if (location.hash.startsWith('#/edit')) {
      const end = d.end, side = +d.side, c = edit.card;
      delete edit.ends[end];
      c[end + 'Side'] = side;
      c[end] = d.new ? null : M.resolve(d.id);
      if (d.new) edit.ends[end] = { create: d.new, name: endQ.trim().replace(/^./, (x) => x.toUpperCase()), side };
      else if (!M.inMap(d.id)) edit.ends[end] = { add: true, side };
      if (end === 'to' && !c.kind && (d.new || M.anyCard(d.id).type) === 'Submission') c.kind = 'Entry';
      keepEdit();
      return history.back();
    }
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
  'restore-yes': async () => { await M.restore(pending.data); pending = null; draft = null; edit = null; render(); toast('Backup restored.'); },
  'restore-no': () => { pending = null; render(); },
  undo: async () => { await M.undoRestore(); edit = null; render(); toast('Back to how it was.'); },
  erase: () => { sure = true; render(); }, 'erase-no': () => { sure = false; render(); },
  'erase-yes': async () => { await M.restore({}); draft = null; edit = null; sure = false; last = null; render(); toast('Everything erased.'); },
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
  if (e.target.dataset.ed) return editInput(e.target);
  const k = e.target.dataset.in, v = e.target.value;
  if (!k) return;
  if (k === 'mapQ') { mapQ = v; document.getElementById('maplist').innerHTML = mapList(); return; }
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
  if (e.target.matches('[data-date]') && e.target.value && e.target.value <= M.today()) {
    draft.date = e.target.value;
    try { if (draft.classId) await M.updateClass(draft.classId, { date: draft.date }); await keep(); } catch (err) { saveFailed(err); }
    render();
  }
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
  edit = getMeta('edit') || null;
  if (draft?.tech) draft.tech = { edits: {}, stars: {}, editing: null, entryId: null, ...draft.tech }; // drafts from version 0.1
  // A class left open on another day is closed by itself; an unsaved note is kept.
  if (draft && (draft.started || draft.date) !== M.today() && !draft.text && !draft.more.length && !hasEdits()) {
    if (draft.classId) await finishClass(); else draft = null;
    last = null;
  }
  render();
  offline().catch(console.error);
} catch (e) {
  console.error(e);
  app.innerHTML = '<div class="scroll"><h1>The app could not open its data</h1><p style="margin-top:10px">Close it and open it again. If it keeps happening, tell Claude this message:</p><p class="soft" style="margin-top:10px">' + esc(e?.message || e) + '</p></div>';
}
