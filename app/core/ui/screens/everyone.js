/* Everyone view on the Plan tab (Dec 2026, every destination): a calendar of who is in town, arrival and
   departure times, and who is joining each activity. Uses the people and "who" already in the trip. */
import { S, itemInfo } from '../state.js?v=202612192002';
import { esc, ic, fmtDay, plural } from '../dom.js?v=202612192002';
import { everyone, hereOn, itemsOn, bookingsOn, whoOf, clockText, setTime, validDay } from '../../models/schema.js?v=202612192002';
import { whoChips, toggleWho } from './together.js?v=202612192002';

let editing = null;      // the activity whose "who's going" chips are open
let timesOpen = false;   // kept so a live update doesn't close the times list
export const toggleEveryoneWho = id => { editing = editing === id ? null : id; };
export const keepTimesOpen = () => { timesOpen = !timesOpen; };   // runs as the summary is tapped
export function setEveryoneWho(itemId, k) {
  const it = S.trip.plan.find(p => p.item_id === itemId); if (!it) return;
  const who = toggleWho(it.who || null, k);
  if (who) it.who = who; else delete it.who;
}
export function setEveryoneTime(el) {
  const [id, key] = el.dataset.evtime.split('|');
  setTime(S.trip, id, key, el.value);
  const day = document.getElementById('evDay'); if (day) day.innerHTML = dayDetail(day.dataset.day);   // times show in the day list too
}

const nm = p => p.me ? 'You' : p.name;
/* Each person gets a color from their place in the sorted list of ids. Every phone sees the same people, so every phone
   shows the same colors, with nothing extra to save or sync. The name is always written too, so color is never the only clue. */
const PALETTE = ['#0b7285', '#e8590c', '#7048e8', '#2f9e44', '#d6336c', '#1c7ed6', '#c68a00', '#8d5a3b'];
const colorOf = p => PALETTE[Math.max(0, everyone(S.trip).map(x => x.id).sort().indexOf(p.id)) % PALETTE.length];
const dot = p => `<i class="ev-dot" style="background:${colorOf(p)}" aria-hidden="true"></i>`;
const dayOf = (iso, o) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', o);
const leaveOf = p => p.leave || p.arrive;
const when = (label, hm) => `${label} ${clockText(hm) || '(time not added)'}`;
const movesOn = (p, day) => [p.arrive === day ? when('Arrives', p.arrive_time) : '', leaveOf(p) === day ? when('Leaves', p.leave_time) : ''].filter(Boolean).join(' · ');

/* One row per person, one column per day. A filled cell means in town; the ends of a stay are rounded. */
function calendar(days, sel) {
  const all = everyone(S.trip);
  const head = days.map(d => `<th scope="col" class="${d === sel ? 'sel' : ''}"><button data-act="pday" data-v="${d}" aria-pressed="${d === sel}" aria-label="${esc(fmtDay(d))}"><span>${esc(dayOf(d, { weekday: 'narrow' }))}</span><b>${new Date(d + 'T00:00:00').getDate()}</b></button></th>`).join('');
  const rows = all.map(p => `<tr><th scope="row">${dot(p)}${esc(nm(p))}</th>${days.map(d => {
    const here = hereOn(S.trip, d).some(x => x.id === p.id);
    const cls = here ? `in${d === p.arrive ? ' first' : ''}${d === leaveOf(p) ? ' last' : ''}` : '';
    return `<td class="${d === sel ? 'sel' : ''}"><span class="${cls}" ${here ? `style="background:${colorOf(p)}"` : ''} ${here ? `role="img" aria-label="${esc(nm(p))} in town"` : ''}></span></td>`;
  }).join('')}</tr>`).join('');
  const count = `<tr class="count"><th scope="row">In town</th>${days.map(d => `<td class="${d === sel ? 'sel' : ''}">${hereOn(S.trip, d).length}</td>`).join('')}</tr>`;
  return `<div class="ev-cal" role="region" aria-label="Who is in town each day" tabindex="0"><table><thead><tr><td></td>${head}</tr></thead><tbody>${rows}${count}</tbody></table></div>`;
}

function activity(v, day) {
  const info = itemInfo(v.item_id), all = everyone(S.trip), here = hereOn(S.trip, day), who = whoOf(v);
  const going = who ? all.filter(p => who.includes(p.id)) : here, inTown = new Set(here.map(p => p.id));
  const names = going.map(p => dot(p) + esc(nm(p)) + (who && !inTown.has(p.id) ? ' (not in town)' : '')).join(', ');
  const open = editing === v.item_id;
  return `<div class="ev-item" data-item="${esc(v.item_id)}"><div class="ev-time">${v.time ? esc(clockText(v.time)) : 'Anytime'}</div>
    <div class="ev-body"><b>${esc(info.name)}</b>
    <span class="small">${ic('people', 'style="width:14px;height:14px;vertical-align:-2px;margin-right:4px"')}${v.private ? 'Only you (not shared)' : `${who ? '' : 'Everyone in town: '}${names || 'nobody yet'}`}</span>
    ${v.private ? '' : `<button class="text-btn" data-act="evchange" data-id="${esc(v.item_id)}" aria-expanded="${open}">${open ? 'Done' : 'Change who’s going'}</button>`}
    ${open && !v.private ? whoChips(who, 'evwho', day) : ''}</div></div>`;
}

function dayDetail(day) {
  const here = hereOn(S.trip, day), items = itemsOn(S.trip, day);
  const booked = bookingsOn(S.trip, day).filter(x => !['flight', 'stay'].includes(x.b.kind) && (x.b.share || x.b.shared));
  const people = here.map(p => `<li>${dot(p)}<b>${esc(nm(p))}</b>${movesOn(p, day) ? `<span class="small muted"> · ${esc(movesOn(p, day))}</span>` : ''}</li>`).join('');
  return `<div class="head"><h2>${esc(dayOf(day, { weekday: 'long', month: 'short', day: 'numeric' }))}</h2><span class="label">${here.length} in town</span></div>
    ${here.length ? `<ul class="ev-people">${people}</ul>` : '<p class="small muted">Nobody is in town this day.</p>'}
    <span class="label">${items.length ? plural(items.length, 'activity', 'activities') : 'No activities yet'}</span>
    ${items.map(v => activity(v, day)).join('')}
    ${booked.map(x => `<div class="ev-item"><div class="ev-time">${x.time ? esc(clockText(x.time)) : 'Anytime'}</div><div class="ev-body"><b>${esc(x.b.title || 'Booking')}</b><span class="small muted">Shared booking</span></div></div>`).join('')}
    <button class="btn line sm" data-act="pscope" data-v="day" style="align-self:flex-start">Add or move activities</button>`;
}

function timesList() {
  const field = (p, key, label, date) => `<label class="f">${label}${validDay(date) ? ' ' + esc(dayOf(date, { month: 'short', day: 'numeric' })) : ''}<input type="time" data-evtime="${esc(p.id)}|${key}" value="${esc(p[key] || '')}"></label>`;
  return `<details class="ev-times" ${timesOpen ? 'open' : ''}><summary data-act="evtimes">Arrival and departure times</summary>
    <p class="small muted">Dates come from each person’s trip dates. ${S.trip.live ? 'Times are shared with your group.' : 'Times show on this phone, and go along when you share the group plan.'}</p>
    ${everyone(S.trip).map(p => `<div class="ev-person"><b>${dot(p)}${esc(nm(p))}</b><div class="fields">${field(p, 'arrive_time', 'Arrives', p.arrive)}${field(p, 'leave_time', 'Leaves', leaveOf(p))}</div></div>`).join('')}</details>`;
}

export function everyoneView(days, sel) {
  return `<div class="block" style="padding-top:16px">${calendar(days, sel)}${timesList()}</div>
    <div class="block" id="evDay" data-day="${sel}" style="padding-top:20px">${dayDetail(sel)}</div>`;
}
