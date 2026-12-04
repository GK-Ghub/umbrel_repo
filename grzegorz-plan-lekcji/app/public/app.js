'use strict';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_PL = {
  Monday: 'Poniedziałek', Tuesday: 'Wtorek', Wednesday: 'Środa',
  Thursday: 'Czwartek', Friday: 'Piątek', Saturday: 'Sobota', Sunday: 'Niedziela'
};
const DAY_SHORT_PL = {
  Monday: 'Pon', Tuesday: 'Wt', Wednesday: 'Śr',
  Thursday: 'Czw', Friday: 'Pt', Saturday: 'Sob', Sunday: 'Nd'
};

const TYPE_META = {
  lesson: { label: 'Lekcja', icon: '📘' },
  break: { label: 'Przerwa', icon: '☕' },
  activity: { label: 'Zajęcia dodatkowe', icon: '⚽' },
  other: { label: 'Inne', icon: '📌' }
};

const PALETTE = ['#4f8cff', '#ff6b9d', '#2ecc71', '#f5a623', '#9b59b6', '#1abc9c', '#e74c3c', '#f1c40f', '#3498db', '#e67e22'];

const EXAMPLE_JSON = `{
  "name": "Janek",
  "color": "#4f8cff",
  "avatar": "👦",
  "schedule": {
    "Poniedziałek": [
      { "start": "08:00", "end": "08:45", "title": "Matematyka", "type": "lesson", "room": "12" },
      { "start": "08:50", "end": "09:35", "title": "Język polski", "type": "lesson", "room": "7" },
      { "start": "15:00", "end": "16:30", "title": "Piłka nożna", "type": "activity", "room": "boisko" }
    ],
    "Wtorek": [
      { "start": "08:00", "end": "08:45", "title": "Matematyka", "type": "lesson" }
    ]
  }
}`;

let plans = [];
let config = { daysOff: [] };
let currentTab = 'today';
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth();

// ── Utilities ───────────────────────────────────────────────────────

const $ = (sel) => document.querySelector(sel);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function pad(n) { return String(n).padStart(2, '0'); }
function toMin(t) { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; }
function fmtMin(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }
function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function todayKey() { const d = new Date(); return DAYS[(d.getDay() + 6) % 7]; }
function todayDateKey() {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function todayIsOff() { return config.daysOff.includes(todayDateKey()); }

function colorFor(plan) { return plan.color || PALETTE[Math.abs(hash(plan.id)) % PALETTE.length]; }
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return h; }

async function api(path, opts = {}) {
  const res = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts));
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || res.statusText || 'Błąd');
  }
  return res.json();
}

function toast(msg, isError) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

// ── Timeline + status helpers ───────────────────────────────────────

function timelineFor(plan, day) {
  const entries = (plan.schedule[day] || []).slice().sort((a, b) => a.start.localeCompare(b.start));
  const blocks = [];
  entries.forEach((e, i) => {
    if (i > 0) {
      const prevEnd = toMin(entries[i - 1].end);
      const gap = toMin(e.start) - prevEnd;
      if (gap > 0) {
        blocks.push({ type: 'break', auto: true, start: fmtMin(prevEnd), end: e.start, title: 'Przerwa', gap });
      }
    }
    blocks.push(Object.assign({}, e, { auto: false }));
  });
  return blocks;
}

function statusFor(plan, day) {
  if (todayIsOff()) return { kind: 'off' };
  const entries = plan.schedule[day] || [];
  const now = nowMin();
  if (entries.length === 0) return { kind: 'free' };

  const first = entries[0];
  const last = entries[entries.length - 1];
  if (now < toMin(first.start)) return { kind: 'before', first };
  if (now >= toMin(last.end)) return { kind: 'done', last };

  let current = null;
  let next = null;
  for (const b of timelineFor(plan, day)) {
    if (toMin(b.start) <= now && now < toMin(b.end)) current = b;
    if (!next && toMin(b.start) > now) next = b;
  }
  if (current) return { kind: 'active', current, next };
  return { kind: 'break', next };
}

// ── Rendering: now bar ──────────────────────────────────────────────

function updateClock() {
  const d = new Date();
  $('#clock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
  $('#clock-sec').textContent = ':' + pad(d.getSeconds());
  $('#date').textContent = DAY_PL[todayKey()] + ', ' +
    d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
}

function renderChips() {
  const wrap = $('#chips');
  wrap.innerHTML = '';
  const today = todayKey();

  plans.forEach((p) => {
    const s = statusFor(p, today);
    const chip = document.createElement('div');
    chip.className = 'chip';

    let name = p.name;
    let sub = '';
    let icon = p.avatar ? p.avatar + ' ' : '';

    if (s.kind === 'off') { sub = 'dzień wolny 🎉'; }
    else if (s.kind === 'free') { sub = 'dziś wolne'; }
    else if (s.kind === 'before') { sub = 'szkoła od ' + s.first.start; }
    else if (s.kind === 'done') { sub = 'koniec o ' + s.last.end + ' ✓'; }
    else if (s.kind === 'active') {
      const left = toMin(s.current.end) - nowMin();
      if (s.current.type === 'break') {
        sub = 'przerwa do ' + s.current.end;
      } else {
        name += ' · ' + s.current.title;
        sub = 'do ' + s.current.end + ' (zostało ' + left + ' min)';
      }
    } else if (s.kind === 'break') {
      name += ' · przerwa';
      sub = s.next ? 'do ' + s.next.start : '';
    }

    chip.innerHTML =
      '<span class="dot" style="background:' + esc(colorFor(p)) + '"></span>' +
      '<span class="chip-body">' +
        '<span class="chip-name">' + esc(icon + name) + '</span>' +
        '<span class="chip-sub">' + esc(sub) + '</span>' +
      '</span>';
    wrap.appendChild(chip);
  });
}

function renderTimelineBar() {
  const wrap = $('#tl-wrap');
  if (todayIsOff()) { wrap.classList.add('hidden'); return; }
  const today = todayKey();
  let min = Infinity;
  let max = -Infinity;

  plans.forEach((p) => {
    (p.schedule[today] || []).forEach((e) => {
      min = Math.min(min, toMin(e.start));
      max = Math.max(max, toMin(e.end));
    });
  });

  if (!isFinite(min)) { wrap.classList.add('hidden'); return; }
  wrap.classList.remove('hidden');
  $('#tl-from').textContent = fmtMin(min);
  $('#tl-to').textContent = fmtMin(max);

  const now = nowMin();
  const pct = Math.max(0, Math.min(100, ((now - min) / (max - min)) * 100));
  $('#tl-marker').style.left = pct + '%';
}

// ── Rendering: today ────────────────────────────────────────────────

let selectedTodayKid = null;

function selectTodayKid(id) {
  selectedTodayKid = id;
  renderToday();
}

function renderToday() {
  const view = $('#view-today');
  if (plans.length === 0) { view.innerHTML = emptyState(); return; }

  if (todayIsOff()) {
    view.innerHTML = '<div class="card dayoff-banner"><h2>🎉 Dzień wolny</h2>' +
      '<p class="muted">Dzisiaj oznaczono jako dzień wolny — brak zajęć dla wszystkich dzieci.</p></div>';
    return;
  }

  view.innerHTML = renderTodayMobile() + renderTodayDesktop();
}

function renderTodayMobile() {
  if (!selectedTodayKid || !plans.some((p) => p.id === selectedTodayKid)) {
    selectedTodayKid = plans[0].id;
  }
  const kid = plans.find((p) => p.id === selectedTodayKid);
  const day = todayKey();

  const pills = '<div class="kid-switcher">' + plans.map((p) =>
    '<button class="kid-pill' + (p.id === kid.id ? ' active' : '') + '" onclick="selectTodayKid(\'' + esc(p.id) + '\')">' +
      esc(p.avatar || '') + ' ' + esc(p.name) +
    '</button>'
  ).join('') + '</div>';

  let content;
  if ((kid.schedule[day] || []).length === 0) {
    content = '<div class="card dayoff-banner"><h2>😴 Dziś wolne</h2>' +
      '<p class="muted">Brak zajęć dla ' + esc(kid.name) + '.</p></div>';
  } else {
    content = nowHero(kid) + '<div class="card kid-body">' + renderBlocks(timelineFor(kid, day)) + '</div>';
  }

  return '<div class="mobile-only">' + pills + content + finishStrip() + '</div>';
}

function renderTodayDesktop() {
  const day = todayKey();
  const summary = desktopSummary(day);
  const cards = plans.map((p) => kidCard(p, day)).join('');
  return '<div class="desktop-only">' + summary + '<div class="grid">' + cards + '</div></div>';
}

function desktopSummary(day) {
  const now = nowMin();
  const finishers = plans
    .map((p) => {
      const entries = p.schedule[day] || [];
      return { plan: p, end: entries.length ? toMin(entries[entries.length - 1].end) : null };
    })
    .filter((f) => f.end !== null)
    .sort((a, b) => a.end - b.end);

  const items = finishers.map((f) => {
    const diff = f.end - now;
    let note;
    if (diff <= 0) note = '<span class="finish-in">zakończone ✓</span>';
    else if (diff < 60) note = '<span class="finish-in">za ' + diff + ' min</span>';
    else note = '<span class="finish-in">za ' + Math.floor(diff / 60) + ' h ' + (diff % 60) + ' min</span>';
    return '<div class="summary-item' + (diff <= 0 ? ' done' : '') + '">' +
      '<span class="dot" style="background:' + esc(colorFor(f.plan)) + '"></span>' +
      '<span>' + esc(f.plan.name) + '</span>' +
      '<span class="finish-time">' + fmtMin(f.end) + '</span>' + note +
      '</div>';
  }).join('');

  return '<div class="summary card"><h2>🏁 Kto kończy o której</h2>' +
    '<div class="summary-list">' + items + '</div></div>';
}

function kidCard(plan, day) {
  const blocks = timelineFor(plan, day);
  const finish = blocks.length ? blocks[blocks.length - 1].end : null;
  const body = blocks.length
    ? '<div class="kid-body">' + renderBlocks(blocks) + '</div>'
    : '<div class="kid-body"><div class="kid-free">Dziś wolne — brak zajęć</div></div>';

  return '<div class="card kid-card">' +
    '<div class="kid-head">' +
      '<span class="kid-avatar">' + esc(plan.avatar || '👧') + '</span>' +
      '<span class="kid-name">' + esc(plan.name) + '</span>' +
      (finish ? '<span class="kid-finish">koniec <b>' + esc(finish) + '</b></span>' : '') +
    '</div>' +
    body +
    '</div>';
}

function nowHero(kid) {
  const day = todayKey();
  const now = nowMin();
  const s = statusFor(kid, day);

  let icon = '📘';
  let statusText = '';
  let timeText = '';
  let progress = '';

  if (s.kind === 'before') {
    icon = '⏰'; statusText = 'Szkoła jeszcze się nie zaczęła'; timeText = 'pierwsze zajęcia o ' + s.first.start;
  } else if (s.kind === 'done') {
    icon = '✅'; statusText = 'Koniec zajęć'; timeText = 'zakończone o ' + s.last.end;
  } else if (s.kind === 'active') {
    const c = s.current;
    const left = toMin(c.end) - now;
    if (c.type === 'break') {
      icon = '☕'; statusText = c.auto ? 'Przerwa' : c.title; timeText = 'do ' + c.end + ' · zostało ' + left + ' min';
    } else {
      icon = (TYPE_META[c.type] || {}).icon || '📘';
      statusText = c.title;
      timeText = c.start + ' – ' + c.end + ' · zostało ' + left + ' min';
      const total = toMin(c.end) - toMin(c.start);
      const done = now - toMin(c.start);
      progress = '<div class="hero-progress"><div class="hero-progress-fill" style="width:' +
        Math.round((done / total) * 100) + '%"></div></div>';
    }
  } else if (s.kind === 'break') {
    icon = '☕'; statusText = 'Przerwa'; timeText = s.next ? 'do ' + s.next.start : '';
  } else {
    icon = '😴'; statusText = 'Dziś wolne'; timeText = 'brak zajęć w planie';
  }

  return '<div class="today-hero card">' +
    '<div class="hero-avatar">' + esc(kid.avatar || '👧') + '</div>' +
    '<div class="hero-main">' +
      '<div class="hero-name">' + esc(kid.name) + '</div>' +
      '<div class="hero-now">' + icon + ' ' + esc(statusText) + '</div>' +
      '<div class="hero-time">' + esc(timeText) + '</div>' +
      progress +
    '</div>' +
    '</div>';
}

function renderBlocks(blocks) {
  const now = nowMin();
  return blocks.map((b) => {
    const isCurrent = toMin(b.start) <= now && now < toMin(b.end);
    const isPast = toMin(b.end) <= now;
    const meta = TYPE_META[b.type] || TYPE_META.other;

    if (b.auto) {
      const dur = b.gap || (toMin(b.end) - toMin(b.start));
      const h = Math.max(22, Math.min(110, Math.round(dur * 2)));
      return '<div class="tl-block auto-break' + (isCurrent ? ' current' : '') + '" style="height:' + h + 'px">' +
        '<span class="tl-break-label">☕ Przerwa · ' + dur + ' min' + (isCurrent ? ' · TERAZ' : '') + '</span>' +
        '</div>';
    }

    let cls = 'tl-block ' + b.type;
    if (isCurrent) cls += ' current';
    if (isPast && !isCurrent) cls += ' past';

    let progress = '';
    if (isCurrent) {
      const total = toMin(b.end) - toMin(b.start);
      const done = now - toMin(b.start);
      progress = '<div class="tl-progress"><div class="tl-progress-fill" style="width:' +
        Math.round((done / total) * 100) + '%"></div></div>';
    }

    const badge = '<span class="badge badge-' + b.type + '">' + meta.icon + ' ' + meta.label + '</span>';
    const nowTag = isCurrent ? '<span class="tag-now">TERAZ</span>' : '';
    const room = b.room ? '<span class="tl-room">📍 ' + esc(b.room) + '</span>' : '';
    const teacher = b.teacher ? '<span class="tl-room">👤 ' + esc(b.teacher) + '</span>' : '';

    return '<div class="' + cls + '">' +
      '<div class="tl-title-row"><span class="tl-title">' + esc(b.title) + '</span>' + badge + nowTag + '</div>' +
      '<div class="tl-sub"><span class="tl-time">' + esc(b.start) + ' – ' + esc(b.end) + '</span>' + room + teacher + '</div>' +
      progress +
      '</div>';
  }).join('');
}

function finishStrip() {
  const day = todayKey();
  const now = nowMin();
  const rows = plans
    .map((p) => {
      const entries = p.schedule[day] || [];
      return { plan: p, end: entries.length ? toMin(entries[entries.length - 1].end) : null };
    })
    .filter((r) => r.end !== null)
    .sort((a, b) => a.end - b.end);

  const items = rows.map((r) => {
    const diff = r.end - now;
    let note;
    if (diff <= 0) note = '✓';
    else if (diff < 60) note = 'za ' + diff + ' min';
    else note = 'za ' + Math.floor(diff / 60) + ' h ' + (diff % 60) + ' min';
    return '<button class="finish-chip' + (r.plan.id === selectedTodayKid ? ' active' : '') + '" onclick="selectTodayKid(\'' + esc(r.plan.id) + '\')">' +
      '<span class="dot" style="background:' + esc(colorFor(r.plan)) + '"></span>' +
      '<span>' + esc(r.plan.name) + '</span>' +
      '<b>' + fmtMin(r.end) + '</b>' +
      '<span class="finish-note">' + note + '</span>' +
      '</button>';
  }).join('');

  return '<div class="finish-strip">' +
    '<div class="finish-title muted">🏁 Kto kończy o której</div>' +
    '<div class="finish-chips">' + items + '</div>' +
    '</div>';
}

// ── Rendering: week ─────────────────────────────────────────────────

let selectedWeekKid = null;

function selectWeekKid(id) {
  selectedWeekKid = id;
  renderWeek();
}

function renderWeek() {
  const view = $('#view-week');
  if (plans.length === 0) { view.innerHTML = emptyState(); return; }

  if (!selectedWeekKid || !plans.some((p) => p.id === selectedWeekKid)) {
    selectedWeekKid = plans[0].id;
  }
  const kid = plans.find((p) => p.id === selectedWeekKid);

  const kidChips = plans.map((p) =>
    '<button class="week-kid' + (p.id === kid.id ? ' active' : '') + '" onclick="selectWeekKid(\'' + esc(p.id) + '\')">' +
      esc(p.avatar || '') + ' ' + esc(p.name) +
    '</button>'
  ).join('');

  const PXM = 1; // 1px per minute
  let min = Infinity;
  let max = -Infinity;
  DAYS.forEach((d) => (kid.schedule[d] || []).forEach((e) => {
    min = Math.min(min, toMin(e.start));
    max = Math.max(max, toMin(e.end));
  }));
  if (!isFinite(min)) { min = 7 * 60; max = 18 * 60; }
  const start = Math.max(6 * 60, Math.floor(min / 30) * 30);
  const end = Math.min(22 * 60, Math.ceil(max / 30) * 30);
  const height = (end - start) * PXM;

  let labels = '';
  for (let t = start; t <= end; t += 30) {
    if (t % 60 === 0) {
      labels += '<span class="week-time-label" style="top:' + ((t - start) * PXM) + 'px">' + fmtMin(t) + '</span>';
    }
  }

  const today = todayKey();
  let cols = '';
  DAYS.forEach((d) => {
    const entries = (kid.schedule[d] || []).slice().sort((a, b) => a.start.localeCompare(b.start));
    const lanes = [];
    entries.forEach((e) => {
      const s = toMin(e.start);
      let lane = lanes.findIndex((l) => l <= s);
      if (lane === -1) { lane = lanes.length; lanes.push(toMin(e.end)); }
      else { lanes[lane] = toMin(e.end); }
      e._lane = lane;
    });
    const laneCount = lanes.length || 1;
    const items = entries.map((e) => {
      const s = toMin(e.start);
      const eMin = toMin(e.end);
      const top = (s - start) * PXM;
      const h = Math.max(20, (eMin - s) * PXM - 2);
      const meta = TYPE_META[e.type] || TYPE_META.other;
      return '<div class="week-block ' + e.type + '" style="top:' + top + 'px; height:' + h + 'px; left:' +
        (e._lane * 100 / laneCount) + '%; width:' + (100 / laneCount) + '%">' +
        '<div class="wb-title">' + meta.icon + ' ' + esc(e.title) + '</div>' +
        (h >= 34 ? '<div class="wb-time">' + esc(e.start) + ' – ' + esc(e.end) + (e.room ? ' · ' + esc(e.room) : '') + '</div>' : '') +
        '</div>';
    }).join('');

    let hourlines = '';
    for (let t = start; t <= end; t += 30) {
      if (t % 60 === 0) {
        hourlines += '<div class="week-hourline" style="top:' + ((t - start) * PXM) + 'px"></div>';
      }
    }

    cols += '<div class="week-day-col' + (d === today ? ' today' : '') + '">' +
      '<div class="week-day-head">' + DAY_SHORT_PL[d] + '</div>' +
      '<div class="week-day-body" style="height:' + height + 'px">' + hourlines + items + '</div>' +
      '</div>';
  });

  view.innerHTML =
    '<div class="card">' +
      '<div class="week-kids">' + kidChips + '</div>' +
      '<div class="week-scroll">' +
        '<div class="week-grid">' +
          '<div class="week-time-col">' +
            '<div class="week-time-head"></div>' +
            '<div class="week-time-body" style="height:' + height + 'px">' + labels + '</div>' +
          '</div>' +
          cols +
        '</div>' +
      '</div>' +
    '</div>';
}

// ── Rendering: manage ───────────────────────────────────────────────

function renderManage() {
  const view = $('#view-manage');
  let html =
    '<div class="manage-toolbar">' +
      '<button class="btn btn-primary" onclick="openEdit()">➕ Dodaj plan</button>' +
      '<button class="btn" onclick="openImport()">📥 Importuj JSON</button>' +
      '<button class="btn" onclick="exportAll()">📤 Eksportuj</button>' +
      '<button class="btn btn-ghost" onclick="loadExample()">✨ Wczytaj przykład</button>' +
    '</div>';

  if (plans.length === 0) {
    html += '<div class="empty"><div class="empty-icon">🗓️</div>' +
      '<h2>Brak planów</h2>' +
      '<p>Dodaj plan dziecka ręcznie, zaimportuj plik JSON albo wczytaj przykład.</p></div>';
  } else {
    html += '<div class="manage-list">';
    plans.forEach((p) => {
      const daysWith = DAYS.filter((d) => (p.schedule[d] || []).length > 0).length;
      html += '<div class="manage-item card">' +
        '<span class="dot" style="background:' + esc(colorFor(p)) + '"></span>' +
        '<div class="manage-info">' +
          '<div class="manage-name">' + esc(p.avatar || '') + ' ' + esc(p.name) + '</div>' +
          '<div class="manage-sub">' + daysWith + ' dni z zajęciami · id: ' + esc(p.id) + '</div>' +
        '</div>' +
        '<div class="manage-actions">' +
          '<button class="btn btn-sm" onclick="openEdit(\'' + esc(p.id) + '\')">Edytuj</button>' +
          '<button class="btn btn-sm btn-danger" onclick="deletePlan(\'' + esc(p.id) + '\')">Usuń</button>' +
        '</div>' +
        '</div>';
    });
    html += '</div>';
  }
  view.innerHTML = html;
}

function emptyState() {
  return '<div class="empty"><div class="empty-icon">🗓️</div>' +
    '<h2>Brak planów lekcji</h2>' +
    '<p>Dodaj plan dziecka ręcznie albo zaimportuj plik JSON.</p>' +
    '<div class="empty-actions">' +
      '<button class="btn btn-primary" onclick="openEdit()">➕ Dodaj plan</button>' +
      '<button class="btn" onclick="openImport()">📥 Importuj JSON</button>' +
      '<button class="btn btn-ghost" onclick="loadExample()">✨ Wczytaj przykład</button>' +
    '</div></div>';
}

// ── Tabs ────────────────────────────────────────────────────────────

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  $('#view-today').classList.toggle('hidden', tab !== 'today');
  $('#view-week').classList.toggle('hidden', tab !== 'week');
  $('#view-calendar').classList.toggle('hidden', tab !== 'calendar');
  $('#view-manage').classList.toggle('hidden', tab !== 'manage');
  if (tab === 'today') renderToday();
  if (tab === 'week') renderWeek();
  if (tab === 'calendar') renderCalendar();
  if (tab === 'manage') renderManage();
}

// ── Editor ──────────────────────────────────────────────────────────

let editing = null;
let editingDay = 'Monday';
let editingIndex = null;

function openEdit(id) {
  const plan = id ? plans.find((p) => p.id === id) : null;
  editing = plan ? JSON.parse(JSON.stringify(plan)) : {
    id: '', name: '', avatar: '', color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
    schedule: {}
  };
  DAYS.forEach((d) => { if (!editing.schedule[d]) editing.schedule[d] = []; });
  editingDay = todayKey();
  editingIndex = null;

  showModal(
    '<div class="modal-wide">' +
      '<h3>' + (editing.id ? 'Edytuj plan' : 'Nowy plan') + '</h3>' +
      '<div class="field-row">' +
        '<label>Imię dziecka<input type="text" id="ed-name" value="' + esc(editing.name) + '"></label>' +
        '<label>Kolor<input type="color" id="ed-color" value="' + esc(editing.color || '#4f8cff') + '"></label>' +
        '<label>Emoji<input type="text" id="ed-avatar" value="' + esc(editing.avatar || '') + '" placeholder="👧"></label>' +
      '</div>' +
      '<div class="day-tabs">' +
        DAYS.map((d) => '<button class="day-tab' + (d === editingDay ? ' active' : '') + '" onclick="setEditingDay(\'' + d + '\')">' + DAY_SHORT_PL[d] + '</button>').join('') +
      '</div>' +
      '<div id="ed-day"></div>' +
      '<div class="modal-actions">' +
        '<button class="btn btn-ghost" onclick="closeModal()">Anuluj</button>' +
        '<button class="btn btn-primary" onclick="saveEditing()">Zapisz plan</button>' +
      '</div>' +
    '</div>'
  );
  renderEditorDay();
}

function setEditingDay(day) {
  editingDay = day;
  editingIndex = null;
  document.querySelectorAll('.day-tab').forEach((b) => b.classList.toggle('active', b.textContent === DAY_SHORT_PL[day]));
  renderEditorDay();
}

function renderEditorDay() {
  const day = editingDay;
  const entries = editing.schedule[day] || [];
  const list = entries.map((e, i) =>
    '<div class="ed-entry">' +
      '<span class="ed-time">' + esc(e.start) + '–' + esc(e.end) + '</span>' +
      '<span class="ed-title">' + esc(e.title) + '</span>' +
      '<span class="badge badge-' + e.type + '">' + (TYPE_META[e.type] || TYPE_META.other).label + '</span>' +
      '<span class="ed-spacer"></span>' +
      '<button title="Edytuj" onclick="editEntry(' + i + ')">✏️</button>' +
      '<button title="Usuń" onclick="delEntry(' + i + ')">🗑️</button>' +
    '</div>'
  ).join('');

  const f = editingIndex !== null ? entries[editingIndex] : null;

  $('#ed-day').innerHTML =
    '<div class="ed-list">' + (list || '<div class="muted">Brak zajęć w ten dzień.</div>') + '</div>' +
    '<div class="ed-form">' +
      '<input type="time" id="ef-start" value="' + (f ? f.start : '08:00') + '">' +
      '<input type="time" id="ef-end" value="' + (f ? f.end : '08:45') + '">' +
      '<input type="text" id="ef-title" placeholder="Przedmiot / zajęcia" value="' + (f ? esc(f.title) : '') + '">' +
      '<select id="ef-type">' +
        Object.entries(TYPE_META).map(([k, m]) => '<option value="' + k + '"' + (f && f.type === k ? ' selected' : '') + '>' + m.label + '</option>').join('') +
      '</select>' +
      '<input type="text" id="ef-room" placeholder="Sala (opcjonalnie)" value="' + (f && f.room ? esc(f.room) : '') + '">' +
      '<input type="text" id="ef-teacher" placeholder="Nauczyciel (opcjonalnie)" value="' + (f && f.teacher ? esc(f.teacher) : '') + '">' +
      '<button class="btn btn-primary" onclick="saveEntry()">' + (editingIndex !== null ? 'Zaktualizuj zajęcia' : '➕ Dodaj zajęcia') + '</button>' +
    '</div>';
}

function editEntry(i) { editingIndex = i; renderEditorDay(); }

function delEntry(i) {
  editing.schedule[editingDay].splice(i, 1);
  editingIndex = null;
  renderEditorDay();
}

function saveEntry() {
  const start = $('#ef-start').value;
  const end = $('#ef-end').value;
  const title = $('#ef-title').value.trim();
  const type = $('#ef-type').value;
  const room = $('#ef-room').value.trim();
  const teacher = $('#ef-teacher').value.trim();

  if (!start || !end) { toast('Podaj godzinę rozpoczęcia i zakończenia', true); return; }
  if (!title) { toast('Podaj nazwę zajęć', true); return; }
  if (start >= end) { toast('Koniec musi być później niż początek', true); return; }

  const entry = { start, end, title, type };
  if (room) entry.room = room;
  if (teacher) entry.teacher = teacher;

  if (editingIndex !== null) editing.schedule[editingDay][editingIndex] = entry;
  else editing.schedule[editingDay].push(entry);

  editing.schedule[editingDay].sort((a, b) => a.start.localeCompare(b.start));
  editingIndex = null;
  renderEditorDay();
}

async function saveEditing() {
  editing.name = $('#ed-name').value.trim() || 'Plan';
  editing.color = $('#ed-color').value;
  editing.avatar = $('#ed-avatar').value.trim();
  try {
    await api('/api/plans', { method: 'POST', body: JSON.stringify(editing) });
    closeModal();
    await loadPlans();
    toast('Zapisano plan');
  } catch (e) {
    toast(e.message, true);
  }
}

// ── Import / export ─────────────────────────────────────────────────

function openImport() {
  showModal(
    '<div class="modal-card">' +
      '<h3>Importuj plan lekcji</h3>' +
      '<p class="muted">Wgraj plik JSON (jeden plan lub kilka naraz) albo wklej JSON poniżej. Możesz też ' +
      '<a href="/api/example" target="_blank" style="color:var(--accent)">pobrać przykładowy plik</a>.</p>' +
      '<label class="dropzone" id="dropzone">' +
        '<input type="file" id="import-file" accept=".json,application/json" onchange="importFile()">' +
        '<div>📁 Upuść plik tutaj lub kliknij, aby wybrać</div>' +
      '</label>' +
      '<div class="import-example">' +
        '<div class="import-example-head"><span class="muted">Przykładowy JSON — skopiuj i dopasuj do swojego planu:</span>' +
          '<button class="btn btn-sm" onclick="copyExample()">📋 Kopiuj</button>' +
          '<button class="btn btn-sm" onclick="fillExample()">Wstaw do pola</button>' +
        '</div>' +
        '<pre>' + esc(EXAMPLE_JSON) + '</pre>' +
      '</div>' +
      '<textarea id="import-text" placeholder="Wklej tutaj swój plan w formacie JSON..."></textarea>' +
      '<div class="modal-actions">' +
        '<button class="btn btn-ghost" onclick="closeModal()">Anuluj</button>' +
        '<button class="btn btn-primary" onclick="doImport()">Importuj</button>' +
      '</div>' +
    '</div>'
  );

  const dz = $('#dropzone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('over');
    if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
  });
}

function importFile() {
  const f = $('#import-file').files[0];
  if (f) readFile(f);
}

function readFile(f) {
  const r = new FileReader();
  r.onload = () => { $('#import-text').value = r.result; };
  r.readAsText(f);
}

function copyExample() {
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = EXAMPLE_JSON;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('Skopiowano przykład'); }
    catch (e) { toast('Nie udało się skopiować', true); }
    document.body.removeChild(ta);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(EXAMPLE_JSON).then(() => toast('Skopiowano przykład')).catch(fallback);
  } else {
    fallback();
  }
}

function fillExample() {
  const ta = $('#import-text');
  ta.value = EXAMPLE_JSON;
  ta.focus();
}

async function doImport() {
  const txt = $('#import-text').value.trim();
  if (!txt) { toast('Wklej lub wgraj JSON', true); return; }
  let data;
  try { data = JSON.parse(txt); } catch (e) { toast('Niepoprawny JSON: ' + e.message, true); return; }
  try {
    const res = await api('/api/plans/import', { method: 'POST', body: JSON.stringify(data) });
    closeModal();
    await loadPlans();
    toast('Zaimportowano: ' + res.imported.map((p) => p.name).join(', '));
  } catch (e) {
    toast(e.message, true);
  }
}

function exportAll() {
  window.open('/api/plans/export', '_blank');
}

async function loadExample() {
  try {
    const ex = await api('/api/example');
    await api('/api/plans/import', { method: 'POST', body: JSON.stringify(ex) });
    await loadPlans();
    switchTab('today');
    toast('Wczytano przykładowe plany');
  } catch (e) {
    toast(e.message, true);
  }
}

async function deletePlan(id) {
  if (!confirm('Usunąć ten plan?')) return;
  try {
    await api('/api/plans/' + id, { method: 'DELETE' });
    await loadPlans();
    toast('Usunięto plan');
  } catch (e) {
    toast(e.message, true);
  }
}

// ── Calendar (days off) ─────────────────────────────────────────────

function renderCalendar() {
  const view = $('#view-calendar');
  const monthNames = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
  const first = new Date(calYear, calMonth, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const start = new Date(calYear, calMonth, 1 - startOffset);
  const today = todayDateKey();

  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const dk = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    const inMonth = d.getMonth() === calMonth;
    const off = config.daysOff.includes(dk);
    const isToday = dk === today;
    const cls = 'cal-day' + (inMonth ? '' : ' other-month') + (off ? ' off' : '') + (isToday ? ' today' : '');
    cells += '<div class="' + cls + '" onclick="toggleDayOff(\'' + dk + '\')">' +
      '<span class="cal-num">' + d.getDate() + '</span>' +
      (off ? '<span class="cal-tag">wolne</span>' : '') +
      '</div>';
  }

  view.innerHTML =
    '<div class="card">' +
      '<div class="cal-head">' +
        '<button class="btn btn-sm" onclick="changeCalMonth(-1)">‹</button>' +
        '<div class="cal-title">' + monthNames[calMonth] + ' ' + calYear + '</div>' +
        '<button class="btn btn-sm" onclick="changeCalMonth(1)">›</button>' +
        '<button class="btn btn-sm btn-ghost" onclick="calGoToday()">Dziś</button>' +
      '</div>' +
      '<div class="cal-weekdays">' + DAYS.map((d) => '<span>' + DAY_SHORT_PL[d] + '</span>').join('') + '</div>' +
      '<div class="cal-grid">' + cells + '</div>' +
      '<p class="muted cal-hint">Kliknij dzień, aby oznaczyć go jako wolny (święto, dzień wolny od szkoły). Dotyczy całej rodziny.</p>' +
    '</div>';
}

function changeCalMonth(delta) {
  calMonth += delta;
  if (calMonth < 0) { calMonth = 11; calYear--; }
  if (calMonth > 11) { calMonth = 0; calYear++; }
  renderCalendar();
}

function calGoToday() {
  const d = new Date();
  calYear = d.getFullYear();
  calMonth = d.getMonth();
  renderCalendar();
}

async function toggleDayOff(dateKey) {
  const next = config.daysOff.includes(dateKey)
    ? config.daysOff.filter((d) => d !== dateKey)
    : config.daysOff.concat(dateKey).sort();
  try {
    config = await api('/api/config', { method: 'POST', body: JSON.stringify({ daysOff: next }) });
    renderCalendar();
    renderChips();
    renderTimelineBar();
    renderToday();
    toast('Zapisano');
  } catch (e) {
    toast(e.message, true);
  }
}

// ── Modal helpers ───────────────────────────────────────────────────

function showModal(html) {
  $('#modal').innerHTML = html;
  $('#modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  $('#modal-backdrop').classList.add('hidden');
  $('#modal').innerHTML = '';
}

function backdropClick(e) {
  if (e.target === e.currentTarget) closeModal();
}

// ── Boot ────────────────────────────────────────────────────────────

async function loadPlans() {
  try {
    plans = await api('/api/plans');
    config = await api('/api/config');
  } catch (e) {
    toast('Nie udało się wczytać danych', true);
  }
  renderAll();
}

function renderAll() {
  renderChips();
  renderTimelineBar();
  renderToday();
  renderWeek();
  renderCalendar();
  renderManage();
}

updateClock();
loadPlans();

setInterval(() => {
  updateClock();
  renderChips();
  renderTimelineBar();
  // Re-render full views once a minute (also handles day change at midnight).
  if (new Date().getSeconds() === 0) {
    renderToday();
    renderWeek();
    renderManage();
  }
}, 1000);
