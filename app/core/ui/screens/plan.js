/* Planner mode: day strip across the whole trip, timeline or live map per day, add-to-a-day sheet.
   Oct 11 2026: bookings show on their day, closed days are flagged, and trip checks list clashes. */
import { placeName } from '../state.js?v=202612192002';
import { S, P, save, cityName, cityOf, placesIn, itemInfo, homePoint, stayHere, today, addMount, addCleanup, placeById, isPlanner } from '../state.js?v=202612192002';
import { esc, ic, ill, fmtDay, shortDay, plural, modeIcon, toast, $, $$, KIND_NAME } from '../dom.js?v=202612192002';
import { illustrationFor, masthead, bookingLine } from '../components.js?v=202612192002';
import { planDays as tripDays, itemsOn, stayOn, planOf, addToDay, statusOf, isBooked, walkMinutes, km, closedOn, closedText, bookingsOn } from '../../models/schema.js?v=202612192002';
import { tripChecks } from '../../models/checks.js?v=202612192002';
import { clean, wide } from '../theme.js?v=202612192002';
import { checkText } from '../components.js?v=202612192002';
import { openSpot } from './wanderer.js?v=202612192002';
import { mapService } from '../../services/map-service.js?v=202612192002';
import { fareService } from '../../services/fare-service.js?v=202612192002';
import { currencyService } from '../../services/currency-service.js?v=202612192002';
import { showStatus } from './offline.js?v=202612192002';
import { whoChips, whoLine, dayPeople, shareButton, groupNote, toggleWho } from './together.js?v=202612192002';
import { isGroup, whoSaved } from '../../models/schema.js?v=202612192002';
import { everyoneView } from './everyone.js?v=202612192002';

const dayCity = d => { const s = stayOn(S.trip, d); return s ? s.city_id : ''; };

function legHTML(prevLoc, loc, cityId) {
  if (!prevLoc || !loc) return `<div class="leg"><span>Getting there varies</span></div>`;
  const mins = walkMinutes(prevLoc, loc);
  if (km(prevLoc, loc) > 60) return `<div class="leg"><span>Long drive · a tour or a driver, booked ahead</span></div>`;
  if (mins > 120) return `<div class="leg"><span>Longer trip · taxi, driver or car</span><span class="alt" data-fare="${prevLoc.lat},${prevLoc.lng}|${loc.lat},${loc.lng}|${cityId}"></span></div>`;
  return `<div class="leg"><span>${mins >= 25 ? 'Longer walk' : 'Walk'} · about ${mins} min</span>${mins >= 25 ? `<span class="alt" data-fare="${prevLoc.lat},${prevLoc.lng}|${loc.lat},${loc.lng}|${cityId}"></span>` : ''}</div>`;
}
/* Fill taxi estimates after render (fare-service is async). */
export function fillFares(root = document) {
  root.querySelectorAll('[data-fare]').forEach(async el => {
    const [a, b, city] = el.dataset.fare.split('|');
    const [alat, alng] = a.split(',').map(Number), [blat, blng] = b.split(',').map(Number);
    const r = await fareService.estimate({ lat: alat, lng: alng }, { lat: blat, lng: blng }, city);
    if (!r.err) el.textContent = `or taxi ≈ ${currencyService.symbol(r.currency_code)}${r.lo}${r.hi !== r.lo ? '–' + r.hi : ''} (estimate)`;
  });
}

function stopStatus(id, day) {
  const p = placeById(id);
  if (statusOf(S.trip, id) === 'went') return '<div class="went">✓ Went here</div>';
  if (p && closedOn(p, day)) return `<div class="lvl required" style="margin-top:2px">${esc(closedText(p))}. Move it to another day.</div>`;
  if (isBooked(S.trip, id)) return '<div class="lvl none" style="margin-top:2px">Tickets booked</div>';
  if (p && p.booking_status === 'required') return '<div class="lvl required" style="margin-top:2px">Book ahead</div>';
  return '';
}
/* Fixed times on a day: flights, check-ins, trains, tours. */
function dayBookings(day) {
  const bs = bookingsOn(S.trip, day);
  return bs.length ? `<div class="block" style="padding-top:12px;gap:0"><div class="label" style="margin-bottom:2px">Booked</div>${bs.map(x => bookingLine(x.b, x.role, { edit: true })).join('')}</div>` : '';
}

export function timelineView(day, items, withHome) {
  const city = dayCity(day);
  if (!items.length) return dayBookings(day) + `<div class="block" style="padding-top:10px"><p class="serif" style="font-size:18px">An open day. Leave room to wander, or add a stop.</p><button class="btn line" data-act="addstop" data-day="${day}" style="align-self:flex-start">+ Add a stop</button><div data-addstopform hidden></div></div>`;
  const home = withHome && city ? homePoint(city) : null;
  let html = dayBookings(day) + `<div class="block" style="padding-top:14px"><div class="tl"><div class="line"></div>`;
  let prev = null;
  if (home) { html += `<div class="stop" style="align-items:center;padding-bottom:4px"><div class="t any" style="padding-top:0">Start</div><div style="display:flex;justify-content:center"><div style="width:12px;height:12px;transform:rotate(45deg);background:var(--ink)"></div></div><div class="small muted">From <b style="color:var(--ink)">${esc(home.name)}</b></div><div></div></div>`; prev = home; }
  items.forEach((v, i) => {
    const info = itemInfo(v.item_id), went = statusOf(S.trip, v.item_id) === 'went', loc = info.location;
    if (i > 0 || home) html += legHTML(prev, loc, info.city_id || city);
    html += `<div class="stop" data-stop="${esc(v.item_id)}"><div class="t ${v.time ? '' : 'any'}">${v.time ? esc(v.time) : 'Anytime'}</div><div class="num ${went ? 'done' : (v.time ? '' : 'o')}">${i + 1}</div>
      <div style="padding-top:3px;display:flex;flex-direction:column;gap:3px"><div style="font-size:16px;font-weight:600;${went ? 'color:var(--muted)' : ''}">${esc(info.name)}</div><div class="small muted" style="font-size:12px">${esc(KIND_NAME[info.kind] || '')}</div>${whoLine(v)}${stopStatus(v.item_id, day)}<div data-schedform="${v.item_id}" hidden></div></div>
      <button class="handle" data-act="sched" data-id="${v.item_id}" aria-label="Edit or move ${esc(info.name)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg></button></div>`;
    prev = loc || prev;
  });
  html += `</div><button class="btn line sm" data-act="addstop" data-day="${day}" style="margin:14px 0 0 88px;align-self:flex-start;border-style:dashed;color:var(--accent-deep);font-weight:600">+ Add a stop</button><div data-addstopform hidden></div></div>`;
  addMount(() => fillFares());
  return html;
}

let planMap = null;
function mapView(day, items) {
  const city = dayCity(day), home = city ? homePoint(city) : null;
  const pts = items.map((v, i) => ({ v, i, info: itemInfo(v.item_id) })).filter(o => o.info.location);
  if (!P().pin || !pts.some(o => o.v.item_id === P().pin)) P().pin = pts.length ? pts[pts.length - 1].v.item_id : null;
  const list = items.length ? `<div style="padding-top:18px">${items.map((v, i) => `<div style="display:grid;grid-template-columns:24px 56px minmax(0,1fr);gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--rule)"><span style="font-family:var(--mono);font-size:12px;color:var(--accent)">${i + 1}</span><span style="font-family:var(--mono);font-size:12px;color:var(--muted)">${v.time ? esc(v.time) : 'Anytime'}</span><span data-pinrow="${v.item_id}" class="${clean() && v.item_id === P().pin ? 'pinsel' : ''}" style="font-size:14px;font-weight:${v.item_id === P().pin ? 600 : 500}">${esc(itemInfo(v.item_id).name)}${itemInfo(v.item_id).location ? '' : ' <span class="small faint">(not on the map)</span>'}</span></div>`).join('')}</div>` : `<p class="serif" style="font-size:17px;padding-top:14px">No stops on this day yet. Switch to Timeline to add one.</p>`;
  addMount(() => {
    const el = document.getElementById('planMap'); if (!el) return;
    const c = cityOf(city || S.C.edition.city_ids[0]);
    planMap = mapService.create(el, { center: home || c.center, zoom: 14, illustration: illustrationFor(c), onMode: m => showStatus(document.getElementById('planMapStatus'), m) });
    const markers = pts.map(o => ({ id: o.v.item_id, name: o.info.name, location: o.info.location, number: o.i + 1, hollow: !o.v.time, went: statusOf(S.trip, o.v.item_id) === 'went' }));
    const draw = () => mapService.setMarkers(planMap, markers, { selectedId: P().pin, route: true, routeStart: home, onTap: id => { P().pin = id; save(); draw(); if (clean()) { markList(); openSpot(id); } else pinCard(items, home); } });
    draw();
    mapService.fitTo(planMap, markers.map(m => m.location).concat(home ? [home] : []));
    if (!clean()) pinCard(items, home);
    addCleanup(() => { mapService.destroy(planMap); planMap = null; });
  });
  return `<div class="block" style="padding-top:12px"><div class="wmap small"><div class="wcanvas" id="planMap"></div></div><div data-mapstatus id="planMapStatus" style="padding-top:8px"></div><div id="pinCard"></div>${list}</div>`;
}
/* QA 3 (Nov 2026), wide screens: the day's list and its map side by side. The map follows the list: hovering or
   focusing a stop picks its pin, and tapping a pin highlights the stop (and opens its details, as on the phone). */
let splitDraw = null;
function mapPane(day, items) {
  const city = dayCity(day), home = city ? homePoint(city) : null;
  const pts = items.map((v, i) => ({ v, i, info: itemInfo(v.item_id) })).filter(o => o.info.location);
  if (!P().pin || !pts.some(o => o.v.item_id === P().pin)) P().pin = pts.length ? pts[0].v.item_id : null;
  const off = items.filter(v => !itemInfo(v.item_id).location).length;
  addMount(() => {
    const el = document.getElementById('planMap'); if (!el) return;
    const c = cityOf(city || S.C.edition.city_ids[0]);
    planMap = mapService.create(el, { center: home || c.center, zoom: 14, illustration: illustrationFor(c), onMode: m => showStatus(document.getElementById('planMapStatus'), m) });
    const markers = pts.map(o => ({ id: o.v.item_id, name: o.info.name, location: o.info.location, number: o.i + 1, hollow: !o.v.time, went: statusOf(S.trip, o.v.item_id) === 'went' }));
    const mark = (scroll) => document.querySelectorAll('[data-stop]').forEach(s => { const on = s.dataset.stop === P().pin; s.classList.toggle('pinsel', on); if (on && scroll) s.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    splitDraw = (id, scroll) => { if (id) P().pin = id; mapService.setMarkers(planMap, markers, { selectedId: P().pin, route: true, routeStart: home, onTap: tid => { splitDraw(tid, true); save(); openSpot(tid); } }); mark(scroll); };
    splitDraw();
    mapService.fitTo(planMap, markers.map(m => m.location).concat(home ? [home] : []));
    const list = document.querySelector('.plan-list');
    const pick = e => { const s = e.target.closest && e.target.closest('[data-stop]'); if (s && s.dataset.stop !== P().pin && pts.some(o => o.v.item_id === s.dataset.stop)) splitDraw(s.dataset.stop); };
    if (list) { list.addEventListener('mouseover', pick); list.addEventListener('focusin', pick); }
    addCleanup(() => { if (list) { list.removeEventListener('mouseover', pick); list.removeEventListener('focusin', pick); } mapService.destroy(planMap); planMap = null; splitDraw = null; });
  });
  return `<div class="wmap plan-map"><div class="wcanvas" id="planMap"></div></div><div data-mapstatus id="planMapStatus" style="padding-top:8px"></div>${items.length ? (off ? `<p class="small muted" style="margin-top:6px">${plural(off, 'stop')} not on the map.</p>` : '') : '<p class="small muted" style="margin-top:6px">No stops on this day yet. Add one from the list.</p>'}`;
}
function pinCard(items, home) {
  const el = document.getElementById('pinCard'); if (!el) return;
  const idx = items.findIndex(v => v.item_id === P().pin); if (idx < 0) { el.innerHTML = ''; return; }
  const v = items[idx], info = itemInfo(v.item_id), loc = info.location;
  const prev = idx > 0 ? itemInfo(items[idx - 1].item_id).location : home;
  const mins = prev && loc ? walkMinutes(prev, loc) : null;
  const links = loc ? mapService.openInMapsLink({ lat: loc.lat, lng: loc.lng, name: info.name }) : null;
  el.innerHTML = `<div style="display:grid;grid-template-columns:30px minmax(0,1fr);gap:12px;align-items:start;padding-top:16px"><div class="num ${v.time ? '' : 'o'}">${idx + 1}</div><div style="display:flex;flex-direction:column;gap:3px"><div style="font-size:17px;font-weight:600">${esc(info.name)}</div><div style="font-family:var(--mono);font-size:12px;color:var(--accent-deep)">${v.time ? esc(v.time) : 'Anytime'} · ${esc(KIND_NAME[info.kind] || '')}</div>${mins && mins <= 120 ? `<div class="serif" style="font-size:15px;color:var(--muted)">About ${mins} min on foot from the previous stop.</div>` : ''}</div></div>
    ${links ? `<div style="display:flex;gap:8px;flex-wrap:wrap;padding-left:42px;margin-top:8px"><a class="btn sm" href="${esc(links.apple)}" target="_blank" rel="noopener">Apple Maps ↗</a><a class="btn line sm" href="${esc(links.google)}" target="_blank" rel="noopener">Google Maps ↗</a></div>` : ''}`;
}

/* Things saved but not on a day yet */
function trayBlock() {
  const scheduled = new Set(S.trip.plan.map(p => p.item_id));
  const ids = [...new Set(S.trip.saved.filter(s => s.status === 'want').map(s => s.place_id).concat(S.trip.booked, (S.trip.group_saved || []).map(x => x.place_id)))].filter(id => !scheduled.has(id) && placeById(id));
  const days = tripDays(S.trip);
  return `<div class="block"><div class="head"><h2>Saved, not on a day yet</h2><span class="label">${ids.length}</span></div>${ids.length ? `<div>${ids.map(id => { const nb = nearbyDay(id), info = itemInfo(id); return `<div class="prow" style="grid-template-columns:40px minmax(0,1fr) auto">${ill(info.kind, 40)}<div><div style="font-weight:600">${esc(info.name)}</div><div class="small muted">${esc(cityName(info.city_id))}${nb ? ` · near ${esc(nb.name)}, fits Day ${days.indexOf(nb.day) + 1}` : ''}</div>${whoSaved(S.trip, id).length ? `<div class="small" style="color:var(--accent-deep)">★ ${esc(whoSaved(S.trip, id).join(', '))} saved this</div>` : ''}</div><button class="btn line sm" data-act="addsheet" data-id="${id}">Add to a day</button></div>`; }).join('')}</div>` : '<p class="small muted">Tap “Want to go” on any place and it waits here until you give it a day.</p>'}
    ${clean() ? '<button class="btn line sm" data-act="pview" data-v="sights" style="align-self:flex-start">Browse places</button>' : '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn line sm" data-act="pview" data-v="sights">Browse sights</button><button class="btn line sm" data-act="pview" data-v="experiences">Experiences</button><button class="btn line sm" data-act="pview" data-v="trips">Day trips</button></div>'}</div>`;
}

/* Clashes across the whole trip: closed days, wrong city, overlapping bookings, flights. */
function checksBlock() {
  const cs = tripChecks(S.trip, { placeById, cityName });
  if (!cs.length) return '';
  const warn = cs.filter(c => c.level === 'warn').length;
  if (clean()) {   /* clean theme: counts both kinds, and closed-day lines name the real date */
    const rem = cs.length - warn;
    const sum = [warn ? plural(warn, 'thing') + ' to look at' : '', rem ? plural(rem, 'reminder') : ''].filter(Boolean).join(', ');
    return `<details class="checks" ${warn ? 'open' : ''}><summary><b>Trip checks</b><span class="small muted"> · ${sum}</span></summary>
    <ul class="plain">${cs.map(c => `<li class="small"><span class="lvl ${c.level === 'warn' ? 'required' : 'optional'}" style="margin:0 8px 0 0">${c.day ? esc(shortDay(c.day)) : 'Trip'}</span>${esc(checkText(c))}</li>`).join('')}</ul></details>`;
  }
  return `<details class="checks" ${warn ? 'open' : ''}><summary><b>Trip checks</b><span class="small muted"> · ${warn ? plural(warn, 'thing') + ' to look at' : plural(cs.length, 'reminder')}</span></summary>
    <ul class="plain">${cs.map(c => `<li class="small"><span class="lvl ${c.level === 'warn' ? 'required' : 'optional'}" style="margin:0 6px 0 0;font-weight:600">${c.day ? esc(shortDay(c.day)) : ''}</span>${esc(c.text)}</li>`).join('')}</ul></details>`;
}

export function nearbyDay(id) {
  const info = itemInfo(id); if (!info.location) return null;
  let best = null;
  tripDays(S.trip).forEach(d => {
    if (dayCity(d) && dayCity(d) !== info.city_id) return;
    if (info.place && closedOn(info.place, d)) return;
    itemsOn(S.trip, d).forEach(v => { if (v.item_id === id) return; const l2 = itemInfo(v.item_id).location; if (l2) { const dist = km(info.location, l2); if (dist < 0.9 && (!best || dist < best.dist)) best = { day: d, dist, name: itemInfo(v.item_id).name }; } });
  });
  return best;
}

export function renderPlan(seg) {
  const days = tripDays(S.trip);
  const shareBtn = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn sm" data-act="planshare">${ic('share', 'style="width:16px;height:16px"')}${S.trip.live ? 'Share this plan' : 'Share this plan with your group'}</button>${S.trip.live ? '<span class="small muted">Shared live</span>' : ''}</div>`;
  const head = masthead() + `<div class="greet"><h1>Day by day.</h1>${days.length ? '' : '<p class="lede">Give things a day, and a time if you like. Everything can move.</p>'}</div>${seg}${days.length ? shareBtn : ''}`;
  if (!days.length) return head + `<div class="block" style="padding-top:14px"><p class="serif" style="font-size:18px;margin:0">When is your trip?</p><p class="small muted">Add your dates to lay out your days. No need to have a place to stay yet.</p><div class="fields"><label class="f">Trip starts<input type="date" data-bind="dates.start" value="${esc((S.trip.dates || {}).start || '')}"></label><label class="f">Trip ends<input type="date" data-bind="dates.end" value="${esc((S.trip.dates || {}).end || '')}"></label></div><button class="btn line sm" data-act="go" data-tab="places" style="align-self:flex-start">Browse places to save</button></div>`;
  if (!P().pday || !days.includes(P().pday)) P().pday = days.includes(today()) ? today() : days[0];
  /* Group planning (Dec 2026): trips with other people get a second view of the whole group. */
  const scope = isGroup(S.trip) ? `<div class="seg2" role="group" aria-label="Whose plan" style="margin-top:12px"><button data-act="pscope" data-v="day" aria-pressed="${P().pscope !== 'all'}">Day plan</button><button data-act="pscope" data-v="all" aria-pressed="${P().pscope === 'all'}">Everyone</button></div>` : '';
  if (scope && P().pscope === 'all') return head + scope + everyoneView(days, P().pday);
  const day = P().pday, di = days.indexOf(day), items = itemsOn(S.trip, day), city = dayCity(day);
  const multi = S.C.edition.city_ids.length > 1;   /* single-city trips: no city under every day */
  const strip = `<div class="daystrip" role="group" aria-label="Trip days">${days.map(d => { const n = itemsOn(S.trip, d).length + bookingsOn(S.trip, d).length, dt = new Date(d + 'T00:00:00'), dc = dayCity(d); return `<button class="day" data-act="pday" data-v="${d}" aria-pressed="${d === day}" aria-label="${esc(fmtDay(d))}${dc ? ', ' + esc(cityName(dc)) : ''}, ${n} planned"><span class="dw">${dt.toLocaleDateString('en-US', { weekday: 'short' })}</span><span class="dn">${dt.getDate()}</span><span class="dc">${esc(dc && multi ? cityName(dc) : '')}</span><span class="dots">${'<i></i>'.repeat(Math.min(n, 4))}</span></button>`; }).join('')}</div>`;
  const toggle = `<div class="seg2" role="group" aria-label="View" style="margin-top:16px"><button data-act="pmode" data-v="timeline" aria-pressed="${P().pmode !== 'map'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><path d="M6 7v10M11 5h9M11 19h9M11 12h6"/></svg>Timeline</button><button data-act="pmode" data-v="map" aria-pressed="${P().pmode === 'map'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/></svg>Map</button></div>`;
  const leg = S.trip.legs.find(l => l.date === day);
  const mode = leg && S.C.edition.leg_modes.find(m => m.id === leg.mode);
  const travel = leg ? `<div class="travelday">${ic(modeIcon(leg.mode))}<span><b>Travel day:</b> ${esc(cityName(leg.from_city_id))} to ${esc(cityName(leg.to_city_id))}${mode ? ' by ' + esc(mode.label.toLowerCase()) : ''}. Keep the plan light.</span></div>` : '';
  const dayHead = `<div class="block" style="padding-top:22px;gap:4px"><div class="head"><h2>${esc(new Date(day + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }))}</h2><span class="label">Day ${di + 1}${city ? ' · ' + esc(cityName(city)) : ''}</span></div>
    <div style="font-family:var(--mono);font-size:11.5px;color:var(--muted)">${items.length ? plural(items.length, 'stop') : 'Open day'}</div>${travel}${dayPeople(day)}</div>`;
  const share = isGroup(S.trip) && !S.trip.live ? `<div class="block" style="padding-top:8px;gap:6px">${shareButton()}${groupNote()}</div>` : '';
  if (wide()) return head + scope + checksBlock() + share + strip + `<div class="plan-split"><div class="plan-list">${dayHead}${timelineView(day, items, true)}${trayBlock()}</div><aside class="plan-mapcol" aria-label="Map of ${esc(fmtDay(day))}">${mapPane(day, items)}</aside></div>`;
  const body = P().pmode === 'map' ? dayBookings(day) + mapView(day, items) : timelineView(day, items, true);
  return head + scope + checksBlock() + share + strip + toggle + dayHead + body + trayBlock();
}

/* ---------- schedule form and add-to-a-day sheet ---------- */
export function openSched(id) {
  if (isPlanner() && !planOf(S.trip, id)) return openAddSheet(id);
  $$('[data-schedform]').forEach(el => { el.hidden = true; el.innerHTML = ''; });
  const box = document.querySelector(`[data-schedform="${id}"]`); if (!box) return;
  const cur = planOf(S.trip, id) || {}; const days = tripDays(S.trip); const mn = days[0] || '', mx = days[days.length - 1] || '';
  const p = placeById(id);
  schedWho = cur.who || null; schedId = id;
  box.hidden = false;
  box.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
    <div class="fields"><label class="f">Day<input type="date" id="sd-${id}" value="${esc(cur.date || mn)}" ${mn ? `min="${mn}"` : ''} ${mx ? `max="${mx}"` : ''}></label><label class="f">Time (optional)<input type="time" id="st-${id}" value="${esc(cur.time || '')}"></label></div>
    ${p && closedText(p) ? `<p class="small" style="color:var(--coral-ink);margin:0">${esc(closedText(p))}.</p>` : ''}
    <div data-whobox="${id}">${whoChips(schedWho, 'schedwho', cur.date)}</div>
    ${S.trip.live ? `<label class="check" style="min-height:32px"><input type="checkbox" id="sp-${id}" ${cur.private ? 'checked' : ''}><span class="small">Only me (don’t share with the group)</span></label>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="savesched" data-id="${id}">Save</button>${cur.date && isPlanner() ? `<button class="btn line sm" data-act="move" data-id="${id}" data-dir="-1">Move earlier</button><button class="btn line sm" data-act="move" data-id="${id}" data-dir="1">Move later</button>` : ''}${cur.date ? `<button class="btn line sm" data-act="unsched" data-id="${id}">Remove from plan</button>` : ''}<button class="btn line sm" data-act="cancelsched" data-id="${id}">Cancel</button></div></div>`;
}

let sheetSel = null, sheetWho = null, schedWho = null, schedId = null;
export const sheetDay = () => sheetSel;
export const sheetWhoSel = () => sheetWho;
export const schedWhoSel = () => schedWho;
/* Who's going chips in the sheet and the schedule form */
export function pickSheetWho(k) { sheetWho = toggleWho(sheetWho, k); const b = $('#sheetWho'); if (b) b.innerHTML = whoChips(sheetWho, 'sheetwho', sheetSel); }
export function pickSchedWho(k) { schedWho = toggleWho(schedWho, k); const b = document.querySelector(`[data-whobox="${schedId}"]`); if (b) b.innerHTML = whoChips(schedWho, 'schedwho', ($('#sd-' + schedId) || {}).value); }
export function setSheetDay(d) {
  sheetSel = d;
  $$('[data-act="pickday"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === d));
  const ab = $('#sheetAddBtn'); if (ab) ab.textContent = 'Add to ' + shortDay(d);
  const wb = $('#sheetWho'); if (wb) wb.innerHTML = whoChips(sheetWho, 'sheetwho', d);
}
export function openAddSheet(id) {
  const all = tripDays(S.trip), info = itemInfo(id), near = nearbyDay(id), p = info.place;
  const days = all.filter(d => !dayCity(d) || !info.city_id || dayCity(d) === info.city_id);
  const open = days.filter(d => !closedOn(p, d));
  const cur = planOf(S.trip, id);
  sheetSel = (cur && cur.date) || (near && near.day) || (open.includes(today()) ? today() : open[0] || days[0]) || null;
  sheetWho = (cur && cur.who) || null;
  const sh = $('#sheet');
  const head = `<div class="grab"></div><div style="display:grid;grid-template-columns:56px minmax(0,1fr);gap:14px;align-items:center">${ill(info.kind, 56)}<div><div class="eyebrow" style="font-size:10px">On your list · ${esc(cityName(info.city_id || S.C.edition.city_ids[0]))}</div><div style="font-size:20px;font-weight:700;letter-spacing:-.015em;line-height:1.2">Add ${esc(info.name)} to a day?</div></div></div>`;
  if (!days.length && !all.length) {   /* no trip dates yet (Dec 2026): ask right here instead of sending her to the stays form */
    sh.innerHTML = head + `<p class="small">When is your trip? Then you can put things on days. No place to stay needed yet.</p>
      <div class="fields"><label class="f">Trip starts<input type="date" id="sheetDs"></label><label class="f">Trip ends<input type="date" id="sheetDe"></label></div>
      <div style="display:flex;gap:8px"><button class="btn" data-act="sheetdates" data-id="${id}" style="flex:1">Save dates</button><button class="btn line" data-act="sheetclose" style="flex:1">Later</button></div>`;
  } else if (!days.length) {
    sh.innerHTML = head + `<p class="small">${all.length ? `None of your days are in ${esc(cityName(info.city_id))} yet. Check your stays.` : 'Add your stays with dates first, then you can place things on days.'}</p><div style="display:flex;gap:8px"><button class="btn" data-act="sheetstays" style="flex:1">Edit my stays</button><button class="btn line" data-act="sheetclose" style="flex:1">Later</button></div>`;
  } else {
    sh.innerHTML = head + `<div class="daypick" role="group" aria-label="Choose a day">${days.map(d => { const shut = closedOn(p, d); return `<button data-act="pickday" data-v="${d}" aria-pressed="${d === sheetSel}" ${shut ? 'class="shut"' : ''}><span>${esc(shortDay(d))}</span><b>${shut ? 'Closed' : `Day ${all.indexOf(d) + 1}${near && near.day === d ? ' · nearby' : ''}`}</b></button>`; }).join('')}</div>
      ${p && closedText(p) ? `<p class="small" style="margin-top:-4px;color:var(--coral-ink)">${esc(closedText(p))}.</p>` : ''}
      ${near ? `<p class="serif" style="font-size:15px;margin-top:-4px">Day ${all.indexOf(near.day) + 1} already has ${esc(near.name)}, just nearby.</p>` : ''}
      <div class="fields" style="align-items:flex-end"><label class="f">Time (optional)<input type="time" id="sheetTime" value="${esc((cur || {}).time || '')}"></label></div>
      <div id="sheetWho">${whoChips(sheetWho, 'sheetwho', sheetSel)}</div>
      ${S.trip.live ? `<label class="check" style="min-height:32px"><input type="checkbox" id="sheetPriv"><span class="small">Only me (don’t share with the group)</span></label>` : ''}
      <div style="display:flex;gap:8px"><button class="btn" data-act="sheetadd" data-id="${id}" id="sheetAddBtn" style="flex:1">Add to ${esc(sheetSel ? shortDay(sheetSel) : 'day')}</button><button class="btn line" data-act="sheetclose" style="flex:1">Later</button></div>`;
  }
  $('#scrim').hidden = false; sh.hidden = false;
}
export function closeSheet() { $('#sheet').hidden = true; $('#scrim').hidden = true; }

export function openAddStop(day) {
  const box = document.querySelector('[data-addstopform]'); if (!box) return;
  const city = dayCity(day);
  const opts = placesIn(city || S.C.edition.city_ids[0]).map(p => [p.id, (p.category === 'day_trip' ? 'Day trip: ' : '') + p.name + (closedOn(p, day) ? ' (closed this day)' : '')]);
  box.hidden = false;
  box.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px;margin-top:12px"><div class="fields"><label class="f">Place or activity<select id="asWhat">${opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label><label class="f" style="flex:0 1 130px">Time (optional)<input type="time" id="asTime"></label></div>
    <div style="display:flex;gap:8px"><button class="btn sm" data-act="addstopsave" data-day="${day}">Add to this day</button><button class="btn line sm" data-act="addstopcancel">Cancel</button></div></div>`;
}
export { addToDay };

/* clean theme: the tapped pin is highlighted in the stop list; its details open in the sheet (no repeated card) */
function markList() { document.querySelectorAll('[data-pinrow]').forEach(el => el.classList.toggle('pinsel', el.dataset.pinrow === P().pin)); }
