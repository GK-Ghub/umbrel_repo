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

let plans = [];
let currentTab = 'today';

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

    if (s.kind === 'free') { sub = 'dziś wolne'; }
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

function renderToday() {
  const view = $('#view-today');
  const today = todayKey();

  if (plans.length === 0) {
    view.innerHTML = emptyState();
    return;
  }

  const finishers = plans
    .map((p) => {
      const entries = p.schedule[today] || [];
      return { plan: p, end: entries.length ? toMin(entries[entries.length - 1].end) : null };
    })
    .filter((f) => f.end !== null)
    .sort((a, b) => a.end - b.end);

  const now = nowMin();
  const summaryItems = finishers.map((f) => {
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

  const summary =
    '<div class="summary card"><h2>🏁 Kto kończy o której</h2>' +
    '<div class="summary-list">' + summaryItems + '</div></div>';

  const cards = plans.map((p) => kidCard(p, today)).join('');
  view.innerHTML = summary + '<div class="grid">' + cards + '</div>';
}

function kidCard(plan, day) {
  const blocks = timelineFor(plan, day);
  const now = nowMin();
  const finish = blocks.length ? blocks[blocks.length - 1].end : null;

  let body;
  if (blocks.length === 0) {
    body = '<div class="kid-free">Dziś wolne — brak zajęć</div>';
  } else {
    body = blocks.map((b) => {
      const isCurrent = toMin(b.start) <= now && now < toMin(b.end);
      const isPast = toMin(b.end) <= now;
      const meta = TYPE_META[b.type] || TYPE_META.other;

      let cls = 'tl-block ' + b.type;
      if (b.auto) cls += ' auto-break';
      if (isCurrent) cls += ' current';
      if (isPast && !isCurrent) cls += ' past';

      let progress = '';
      if (isCurrent && !b.auto) {
        const total = toMin(b.end) - toMin(b.start);
        const done = now - toMin(b.start);
        progress = '<div class="tl-progress"><div class="tl-progress-fill" style="width:' +
          Math.round((done / total) * 100) + '%"></div></div>';
      }

      const badge = b.auto ? '' : '<span class="badge badge-' + b.type + '">' + meta.icon + ' ' + meta.label + '</span>';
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

  return '<div class="card kid-card">' +
    '<div class="kid-head">' +
      '<span class="kid-avatar">' + esc(plan.avatar || '👧') + '</span>' +
      '<span class="kid-name">' + esc(plan.name) + '</span>' +
      (finish ? '<span class="kid-finish">koniec <b>' + esc(finish) + '</b></span>' : '') +
    '</div>' +
    '<div class="kid-body">' + body + '</div>' +
    '</div>';
}

// ── Rendering: week ─────────────────────────────────────────────────

function renderWeek() {
  const view = $('#view-week');
  if (plans.length === 0) { view.innerHTML = emptyState(); return; }

  const today = todayKey();
  let html = '<div class="card week-scroll"><table class="week"><thead><tr><th class="sticky-col">Dziecko</th>';
  DAYS.forEach((d) => {
    html += '<th class="' + (d === today ? 'today-col' : '') + '">' + DAY_SHORT_PL[d] + '</th>';
  });
  html += '</tr></thead><tbody>';

  plans.forEach((p) => {
    const col = colorFor(p);
    html += '<tr><td class="sticky-col kid-cell">' +
      '<span class="dot" style="background:' + esc(col) + '"></span>' + esc(p.avatar || '') + ' ' + esc(p.name) +
      '</td>';
    DAYS.forEach((d) => {
      const entries = p.schedule[d] || [];
      const cells = entries.map((e) => {
        const meta = TYPE_META[e.type] || TYPE_META.other;
        return '<div class="week-item ' + e.type + '" style="border-left-color:' + esc(e.color || col) + '">' +
          '<b>' + esc(e.start) + '</b> ' + meta.icon + ' ' + esc(e.title) +
          '</div>';
      }).join('');
      html += '<td class="' + (d === today ? 'today-col' : '') + '">' + (cells || '<span class="week-empty">—</span>') + '</td>';
    });
    html += '</tr>';
  });

  html += '</tbody></table></div>';
  view.innerHTML = html;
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
  $('#view-manage').classList.toggle('hidden', tab !== 'manage');
  if (tab === 'today') renderToday();
  if (tab === 'week') renderWeek();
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
      '<textarea id="import-text" placeholder=\'{"name":"Janek","schedule":{"Monday":[{"start":"08:00","end":"08:45","title":"Matematyka","type":"lesson"}]}}\'></textarea>' +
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
  } catch (e) {
    toast('Nie udało się wczytać planów', true);
  }
  renderAll();
}

function renderAll() {
  renderChips();
  renderTimelineBar();
  renderToday();
  renderWeek();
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
