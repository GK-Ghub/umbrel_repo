const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PLANS_DIR = path.join(DATA_DIR, 'plans');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const PORT = process.env.PORT || 4100;

fs.mkdirSync(PLANS_DIR, { recursive: true });

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// ── Filesystem helpers ────────────────────────────────────────────────────────

// Lower-case + strip diacritics (including Polish ł, which has no NFD decomposition)
function fold(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l');
}

function slugify(value) {
  const s = fold(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'plan-' + crypto.randomBytes(3).toString('hex');
}

function planFile(id) {
  return path.join(PLANS_DIR, id + '.json');
}

function readPlan(id) {
  try {
    if (!fs.existsSync(planFile(id))) return null;
    return JSON.parse(fs.readFileSync(planFile(id), 'utf8'));
  } catch (e) {
    return null;
  }
}

function writePlan(plan) {
  fs.writeFileSync(planFile(plan.id), JSON.stringify(plan, null, 2));
}

function deletePlan(id) {
  const file = planFile(id);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function listPlans() {
  return fs.readdirSync(PLANS_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => readPlan(f.slice(0, -5)))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch (e) {}
  return { daysOff: [] };
}

function writeConfig(config) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

// ── Normalization (lenient import) ────────────────────────────────────────────

const DAY_ALIASES = {
  monday: 'Monday', mon: 'Monday', poniedzialek: 'Monday', pon: 'Monday',
  tuesday: 'Tuesday', tue: 'Tuesday', wtorek: 'Tuesday', wt: 'Tuesday',
  wednesday: 'Wednesday', wed: 'Wednesday', sroda: 'Wednesday', sr: 'Wednesday',
  thursday: 'Thursday', thu: 'Thursday', czwartek: 'Thursday', czw: 'Thursday',
  friday: 'Friday', fri: 'Friday', piatek: 'Friday', pt: 'Friday',
  saturday: 'Saturday', sat: 'Saturday', sobota: 'Saturday', sob: 'Saturday',
  sunday: 'Sunday', sun: 'Sunday', niedziela: 'Sunday', niedz: 'Sunday', nd: 'Sunday'
};

const TYPES = ['lesson', 'break', 'activity', 'other'];

function normalizeDay(value) {
  return DAY_ALIASES[fold(value)] || null;
}

function normalizeTime(value) {
  const s = String(value || '').trim();
  const m = s.match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
  return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const start = normalizeTime(raw.start);
  const end = normalizeTime(raw.end);
  if (!start || !end) return null;
  if (start >= end) return null;

  const title = String(raw.title || raw.subject || raw.name || '').trim() || '—';

  let type = String(raw.type || '').toLowerCase().trim();
  if (['class', 'subject', 'lekcja', 'zajecia'].includes(type)) type = 'lesson';
  else if (['przerwa', 'recess', 'pause'].includes(type)) type = 'break';
  else if (['extra', 'kolo', 'afterschool', 'after-school', 'zajecia-dodatkowe', 'zajecia dodatkowe'].includes(type)) type = 'activity';
  if (!TYPES.includes(type)) type = 'lesson';

  const entry = { start, end, title, type };
  if (raw.room || raw.location || raw.sala) entry.room = String(raw.room || raw.location || raw.sala).trim();
  if (raw.teacher || raw.nauczyciel) entry.teacher = String(raw.teacher || raw.nauczyciel).trim();
  if (raw.color) entry.color = String(raw.color).trim();
  if (raw.note || raw.notes) entry.note = String(raw.note || raw.notes).trim();
  return entry;
}

function normalizeSchedule(raw) {
  const schedule = {};
  DAYS.forEach(d => { schedule[d] = []; });

  const flat = [];
  if (Array.isArray(raw)) {
    flat.push(...raw);
  } else if (raw && typeof raw === 'object') {
    Object.keys(raw).forEach(key => {
      const day = normalizeDay(key);
      const val = raw[key];
      if (day && Array.isArray(val)) {
        val.forEach(e => flat.push(Object.assign({}, e, { day })));
      }
    });
  }

  flat.forEach(e => {
    const day = normalizeDay(e.day);
    const entry = normalizeEntry(e);
    if (day && entry) schedule[day].push(entry);
  });

  DAYS.forEach(d => schedule[d].sort((a, b) => a.start.localeCompare(b.start)));
  return schedule;
}

function normalizePlan(raw, forcedId) {
  const rawObj = (raw && typeof raw === 'object') ? raw : {};
  const name = String(rawObj.name || rawObj.kid || rawObj.kidName || '').trim() || 'Plan';
  const id = forcedId || slugify(rawObj.id || name);

  const scheduleRaw = rawObj.schedule || rawObj.plan || rawObj.lessons || rawObj.days || rawObj;

  return {
    id,
    name,
    color: rawObj.color || null,
    avatar: rawObj.avatar || rawObj.emoji || null,
    schedule: normalizeSchedule(scheduleRaw)
  };
}

// ── Example data ──────────────────────────────────────────────────────────────

function examplePlans() {
  const lesson = (start, end, title, extra) => Object.assign({ start, end, title, type: 'lesson' }, extra || {});
  const activity = (start, end, title, extra) => Object.assign({ start, end, title, type: 'activity' }, extra || {});

  return [
    {
      id: 'janek',
      name: 'Janek',
      color: '#4f8cff',
      avatar: '👦',
      schedule: {
        Monday: [
          lesson('08:00', '08:45', 'Matematyka', { room: '12' }),
          lesson('08:50', '09:35', 'Język polski', { room: '7' }),
          lesson('09:45', '10:30', 'W-F', { room: 'sala gimnastyczna' }),
          lesson('10:40', '11:25', 'Historia', { room: '15' }),
          lesson('11:35', '12:20', 'Język angielski', { room: '3' }),
          lesson('12:30', '13:15', 'Informatyka', { room: '21' }),
          activity('15:00', '16:30', 'Piłka nożna', { room: 'boisko' })
        ],
        Tuesday: [
          lesson('08:00', '08:45', 'Język polski', { room: '7' }),
          lesson('08:50', '09:35', 'Matematyka', { room: '12' }),
          lesson('09:45', '10:30', 'Biologia', { room: '9' }),
          lesson('10:40', '11:25', 'Geografia', { room: '14' }),
          lesson('11:35', '12:20', 'Muzyka', { room: '4' }),
          lesson('12:30', '13:15', 'Religia', { room: '2' })
        ],
        Wednesday: [
          lesson('08:00', '08:45', 'Matematyka', { room: '12' }),
          lesson('08:50', '09:35', 'Język angielski', { room: '3' }),
          lesson('09:45', '10:30', 'Chemia', { room: '11' }),
          lesson('10:40', '11:25', 'W-F', { room: 'sala gimnastyczna' }),
          lesson('11:35', '12:20', 'Fizyka', { room: '10' })
        ],
        Thursday: [
          lesson('08:00', '08:45', 'Język polski', { room: '7' }),
          lesson('08:50', '09:35', 'Historia', { room: '15' }),
          lesson('09:45', '10:30', 'Matematyka', { room: '12' }),
          lesson('10:40', '11:25', 'Plastyka', { room: '5' }),
          lesson('11:35', '12:20', 'W-F', { room: 'sala gimnastyczna' }),
          activity('14:00', '15:00', 'Szachy', { room: 'świetlica' })
        ],
        Friday: [
          lesson('08:00', '08:45', 'Język angielski', { room: '3' }),
          lesson('08:50', '09:35', 'Matematyka', { room: '12' }),
          lesson('09:45', '10:30', 'Geografia', { room: '14' }),
          lesson('10:40', '11:25', 'Technika', { room: '6' }),
          lesson('11:35', '12:20', 'Godzina wychowawcza', { room: '7' })
        ],
        Saturday: [],
        Sunday: []
      }
    },
    {
      id: 'zosia',
      name: 'Zosia',
      color: '#ff6b9d',
      avatar: '👧',
      schedule: {
        Monday: [
          lesson('08:00', '08:45', 'Język polski', { room: '8' }),
          lesson('08:50', '09:35', 'Matematyka', { room: '13' }),
          lesson('09:45', '10:30', 'Biologia', { room: '9' }),
          lesson('10:40', '11:25', 'Plastyka', { room: '5' }),
          lesson('11:35', '12:20', 'Muzyka', { room: '4' }),
          activity('13:30', '14:30', 'Taniec', { room: 'dom kultury' })
        ],
        Tuesday: [
          lesson('08:00', '08:45', 'Matematyka', { room: '13' }),
          lesson('08:50', '09:35', 'Język polski', { room: '8' }),
          lesson('09:45', '10:30', 'W-F', { room: 'sala gimnastyczna' }),
          lesson('10:40', '11:25', 'Przyroda', { room: '10' }),
          lesson('11:35', '12:20', 'Religia', { room: '2' })
        ],
        Wednesday: [
          lesson('08:00', '08:45', 'Język angielski', { room: '3' }),
          lesson('08:50', '09:35', 'Matematyka', { room: '13' }),
          lesson('09:45', '10:30', 'Język polski', { room: '8' }),
          lesson('10:40', '11:25', 'Informatyka', { room: '21' }),
          lesson('11:35', '12:20', 'W-F', { room: 'sala gimnastyczna' })
        ],
        Thursday: [
          lesson('08:00', '08:45', 'Przyroda', { room: '10' }),
          lesson('08:50', '09:35', 'Matematyka', { room: '13' }),
          lesson('09:45', '10:30', 'Język polski', { room: '8' }),
          lesson('10:40', '11:25', 'Muzyka', { room: '4' }),
          lesson('11:35', '12:20', 'Język angielski', { room: '3' })
        ],
        Friday: [
          lesson('08:00', '08:45', 'Matematyka', { room: '13' }),
          lesson('08:50', '09:35', 'Język polski', { room: '8' }),
          lesson('09:45', '10:30', 'W-F', { room: 'sala gimnastyczna' }),
          lesson('10:40', '11:25', 'Plastyka', { room: '5' }),
          activity('15:30', '17:00', 'Basen', { room: 'pływalnia' })
        ],
        Saturday: [],
        Sunday: []
      }
    }
  ];
}

// ── API routes ────────────────────────────────────────────────────────────────

app.get('/health', (req, res) => res.json({ ok: true }));

app.get('/api/plans', (req, res) => {
  res.json(listPlans());
});

app.get('/api/plans/export', (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="plany-lekcji.json"');
  res.send(JSON.stringify(listPlans(), null, 2));
});

app.get('/api/example', (req, res) => {
  res.json(examplePlans());
});

app.get('/api/plans/:id', (req, res) => {
  const plan = readPlan(slugify(req.params.id));
  if (!plan) return res.status(404).json({ error: 'Nie znaleziono planu' });
  res.json(plan);
});

app.post('/api/plans', (req, res) => {
  try {
    const forcedId = req.body && req.body.id ? slugify(req.body.id) : undefined;
    const plan = normalizePlan(req.body || {}, forcedId);
    writePlan(plan);
    res.json(plan);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/plans/import', (req, res) => {
  try {
    const body = req.body || {};
    let items = Array.isArray(body) ? body : (body.plans || body.kids || [body]);
    const imported = items
      .filter(item => item && typeof item === 'object')
      .map(item => normalizePlan(item));
    imported.forEach(writePlan);
    res.json({ ok: true, imported: imported.map(p => ({ id: p.id, name: p.name })) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.delete('/api/plans/:id', (req, res) => {
  deletePlan(slugify(req.params.id));
  res.json({ ok: true });
});

// ── Global config (days off) ──────────────────────────────────────────────────

function normalizeDate(value) {
  const s = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

app.get('/api/config', (req, res) => res.json(readConfig()));

app.post('/api/config', (req, res) => {
  try {
    const body = req.body || {};
    const config = readConfig();
    if (Array.isArray(body.daysOff)) {
      const seen = new Set();
      const daysOff = [];
      body.daysOff.forEach((d) => {
        const date = typeof d === 'string' ? normalizeDate(d) : normalizeDate(d && d.date);
        if (date && !seen.has(date)) { seen.add(date); daysOff.push(date); }
      });
      daysOff.sort();
      config.daysOff = daysOff;
    }
    writeConfig(config);
    res.json(config);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`Plan Lekcji running on port ${PORT}, data dir: ${DATA_DIR}`);
});
