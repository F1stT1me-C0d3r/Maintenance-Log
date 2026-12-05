const express = require('express');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
const { computeVehicleStatus } = require('./lib/status');

if (!process.env.DATABASE_URL) {
  console.error('ERROR: DATABASE_URL is not set. Link the PostgreSQL plugin to this service in Railway.');
  process.exit(1);
}

const app = express();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false },
});

// ---------------------------------------------------------------------------
// Schema + one-time seeds
// ---------------------------------------------------------------------------
async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS entries (
      id         SERIAL PRIMARY KEY,
      data       TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS vehicles (
      id                   SERIAL PRIMARY KEY,
      make                 TEXT NOT NULL,
      model                TEXT NOT NULL,
      year                 INT  NOT NULL,
      plate                TEXT NOT NULL UNIQUE,
      image_url            TEXT,
      current_mileage      INT,
      tire_installed_on    DATE,
      tire_life_months     INT NOT NULL DEFAULT 72,
      battery_installed_on DATE,
      battery_life_months  INT NOT NULL DEFAULT 48,
      active               BOOLEAN NOT NULL DEFAULT TRUE,
      created_at           TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS mileage_log (
      id          SERIAL PRIMARY KEY,
      vehicle_id  INT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      mileage     INT NOT NULL,
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      logged_by   TEXT,
      note        TEXT
    );
    CREATE INDEX IF NOT EXISTS mileage_log_vehicle_idx ON mileage_log(vehicle_id, recorded_at DESC);
    CREATE TABLE IF NOT EXISTS service_rules (
      id              SERIAL PRIMARY KEY,
      name            TEXT NOT NULL UNIQUE,
      interval_miles  INT,
      interval_months INT,
      soon_miles      INT NOT NULL DEFAULT 500,
      soon_days       INT NOT NULL DEFAULT 30,
      resets          TEXT NOT NULL DEFAULT 'none',   -- none | tire | battery
      placeholder     BOOLEAN NOT NULL DEFAULT TRUE,  -- true until real thresholds are entered
      sort_order      INT NOT NULL DEFAULT 100
    );
    CREATE TABLE IF NOT EXISTS service_baselines (
      id              SERIAL PRIMARY KEY,
      vehicle_id      INT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      rule_id         INT NOT NULL REFERENCES service_rules(id) ON DELETE CASCADE,
      done_on         DATE NOT NULL,
      done_at_mileage INT,
      note            TEXT,
      created_at      TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await seedVehicles();
  await seedRules();
  await applyConfirmedRules();
}

// Import vehicles.json once. After this the database is the source of truth.
async function seedVehicles() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM vehicles');
  if (rows[0].n > 0) return;
  const file = path.join(__dirname, 'vehicles.json');
  if (!fs.existsSync(file)) return;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  let n = 0;
  for (const [make, [entry]] of Object.entries(data.make[0])) {
    for (const m of entry.models) {
      await pool.query(
        `INSERT INTO vehicles (make, model, year, plate, image_url) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (plate) DO NOTHING`,
        [make, m.name, m.year, m.plateNumber, m.imageUrl]
      );
      n++;
    }
  }
  console.log(`Imported ${n} vehicles from vehicles.json`);
}

// PLACEHOLDER intervals. Replace from the Service rules page once the real
// mileage-threshold document is available. Names match the Log service form.
async function seedRules() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM service_rules');
  if (rows[0].n > 0) return;
  const rules = [
    ['Oil & Filter Change',          5000,  6,  'none',    10],
    ['Tire Rotation / Balance',      7500,  6,  'none',    20],
    ['Tire Alignment',               15000, 12, 'none',    30],
    ['Tire Repair / Replacement',    50000, 72, 'tire',    40],
    ['Battery Replacement',          null,  48, 'battery', 50],
    ['Air Filter Change',            15000, 12, 'none',    60],
    ['Brake Pad Replacement',        40000, 36, 'none',    70],
    ['Transmission Fluid Change',    60000, 48, 'none',    80],
    ['Engine Coolant Flush',         60000, 60, 'none',    90],
    ['Fuel Filter Change',           30000, 24, 'none',    100],
    ['Belt Replacement',             75000, 60, 'none',    110],
    ['Hose Replacement',             75000, 60, 'none',    120],
    ['Windshield Wiper Replacement', null,  12, 'none',    130],
    ['Bulb Replacement',             null,  null, 'none',  140],
  ];
  for (const [name, miles, months, resets, order] of rules) {
    await pool.query(
      `INSERT INTO service_rules (name, interval_miles, interval_months, resets, sort_order) VALUES ($1,$2,$3,$4,$5)`,
      [name, miles, months, resets, order]
    );
  }
  console.log('Seeded placeholder service rules');
}

// Confirmed thresholds from the "Typical Vehicle Service Schedule" document (Dec 2026).
// Applied on every start, but only to rules that are still placeholders, so edits made
// on the Service rules page are never overwritten. Oil change uses 5,000 mi as the
// midpoint of the document's 3,000–6,000 range.
const CONFIRMED_RULES = [
  // name, miles, months, resets, sort_order
  ['Oil & Filter Change',              5000,  6,    'none', 10],
  ['Tire Rotation / Balance',          10000, null, 'none', 20],
  ['Tire Alignment',                   10000, null, 'none', 30],
  ['Full-Service Inspection',          12000, 12,   'none', 35],
  ['Major Service (30k / 60k / 90k)',  30000, null, 'none', 36],
];

async function applyConfirmedRules() {
  for (const [name, miles, months, resets, order] of CONFIRMED_RULES) {
    await pool.query(
      `INSERT INTO service_rules (name, interval_miles, interval_months, resets, placeholder, sort_order)
       VALUES ($1,$2,$3,$4,FALSE,$5)
       ON CONFLICT (name) DO UPDATE SET
         interval_miles  = EXCLUDED.interval_miles,
         interval_months = EXCLUDED.interval_months,
         placeholder     = FALSE,
         sort_order      = EXCLUDED.sort_order
       WHERE service_rules.placeholder = TRUE`,
      [name, miles, months, resets, order]
    );
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const asyncRoute = (fn) => (req, res, next) => fn(req, res, next).catch(next);

async function loadEntries() {
  const { rows } = await pool.query('SELECT id, data, created_at FROM entries ORDER BY created_at DESC');
  return rows.map((r) => ({ _id: r.id, ...JSON.parse(r.data) }));
}

async function loadStatusContext() {
  const [rules, baselines, entries] = await Promise.all([
    pool.query('SELECT * FROM service_rules ORDER BY sort_order, name').then((r) => r.rows),
    pool.query('SELECT * FROM service_baselines').then((r) => r.rows),
    loadEntries(),
  ]);
  return { rules, baselines, entries };
}

async function vehicleWithStatus(vehicle, ctx) {
  return { ...vehicle, status: computeVehicleStatus(vehicle, ctx.rules, ctx.entries, ctx.baselines) };
}

// When a service entry is logged, update the matching install date if the rule resets a timer.
async function applyResets(entry) {
  if (!entry.plate || !Array.isArray(entry.items)) return;
  const { rows: rules } = await pool.query("SELECT name, resets FROM service_rules WHERE resets <> 'none'");
  const doneOn = parseEntryDate(entry.date);
  for (const item of entry.items) {
    const rule = rules.find((r) => r.name === item.type);
    if (!rule) continue;
    const col = rule.resets === 'tire' ? 'tire_installed_on' : 'battery_installed_on';
    await pool.query(`UPDATE vehicles SET ${col} = $1 WHERE plate = $2`, [doneOn, entry.plate]);
  }
}

function parseEntryDate(s) {
  const d = s ? new Date(s) : new Date();
  return isNaN(d) ? new Date() : d;
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use(express.json());

app.get('/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
}));

// ----- Entries (existing API, kept compatible) -----
app.get('/api/log', asyncRoute(async (_req, res) => {
  res.json(await loadEntries());
}));

app.post('/api/log', asyncRoute(async (req, res) => {
  const entry = req.body;
  await pool.query('INSERT INTO entries (data) VALUES ($1)', [JSON.stringify(entry)]);
  // Mileage at service also counts as an odometer reading.
  if (entry.plate && Number.isFinite(Number(entry.mileage)) && Number(entry.mileage) > 0) {
    const { rows } = await pool.query('SELECT id FROM vehicles WHERE plate = $1', [entry.plate]);
    if (rows[0]) await recordMileage(rows[0].id, Number(entry.mileage), entry.loggedBy, 'Logged with service', parseEntryDate(entry.date), false);
  }
  await applyResets(entry);
  res.json({ ok: true });
}));

app.put('/api/log', asyncRoute(async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM entries');
    for (const entry of req.body) {
      const { _id, ...data } = entry;
      await client.query('INSERT INTO entries (data) VALUES ($1)', [JSON.stringify(data)]);
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// ----- Vehicles -----
app.get('/api/vehicles', asyncRoute(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM vehicles WHERE ($1::boolean OR active) ORDER BY make, model, year, plate`,
    [req.query.all === '1']
  );
  if (req.query.status === '0') return res.json(rows);
  const ctx = await loadStatusContext();
  res.json(await Promise.all(rows.map((v) => vehicleWithStatus(v, ctx))));
}));

app.get('/api/vehicles/:id', asyncRoute(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM vehicles WHERE id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Vehicle not found' });
  const ctx = await loadStatusContext();
  const vehicle = await vehicleWithStatus(rows[0], ctx);
  const mileage = await pool.query('SELECT * FROM mileage_log WHERE vehicle_id = $1 ORDER BY recorded_at DESC LIMIT 200', [vehicle.id]);
  const baselines = ctx.baselines.filter((b) => b.vehicle_id === vehicle.id);
  const entries = ctx.entries.filter((e) => e.plate === vehicle.plate);
  res.json({ ...vehicle, mileageLog: mileage.rows, baselines, entries });
}));

const vehicleFields = ['make', 'model', 'year', 'plate', 'image_url', 'tire_installed_on', 'tire_life_months', 'battery_installed_on', 'battery_life_months', 'active'];

app.post('/api/vehicles', asyncRoute(async (req, res) => {
  const b = req.body;
  if (!b.make || !b.model || !b.year || !b.plate) return res.status(400).json({ error: 'make, model, year and plate are required' });
  try {
    const { rows } = await pool.query(
      `INSERT INTO vehicles (make, model, year, plate, image_url, tire_installed_on, tire_life_months, battery_installed_on, battery_life_months)
       VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7,72),$8,COALESCE($9,48)) RETURNING *`,
      [b.make, b.model, Number(b.year), b.plate.trim(), b.image_url || null, b.tire_installed_on || null, b.tire_life_months || null, b.battery_installed_on || null, b.battery_life_months || null]
    );
    if (b.current_mileage) await recordMileage(rows[0].id, Number(b.current_mileage), b.logged_by, 'Initial reading');
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'A vehicle with that plate already exists' });
    throw err;
  }
}));

app.patch('/api/vehicles/:id', asyncRoute(async (req, res) => {
  const sets = [];
  const vals = [];
  for (const f of vehicleFields) {
    if (f in req.body) {
      vals.push(req.body[f] === '' ? null : req.body[f]);
      sets.push(`${f} = $${vals.length}`);
    }
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(req.params.id);
  const { rows } = await pool.query(`UPDATE vehicles SET ${sets.join(', ')} WHERE id = $${vals.length} RETURNING *`, vals);
  if (!rows[0]) return res.status(404).json({ error: 'Vehicle not found' });
  res.json(rows[0]);
}));

// ----- Mileage -----
async function recordMileage(vehicleId, mileage, loggedBy, note, recordedAt = new Date(), strict = true) {
  const { rows } = await pool.query('SELECT current_mileage FROM vehicles WHERE id = $1', [vehicleId]);
  if (!rows[0]) throw Object.assign(new Error('Vehicle not found'), { status: 404 });
  const current = rows[0].current_mileage;
  if (strict && current != null && mileage < current) {
    throw Object.assign(new Error(`Reading ${mileage} is lower than the current mileage ${current}. Check the odometer or correct the earlier entry.`), { status: 409 });
  }
  const ins = await pool.query(
    'INSERT INTO mileage_log (vehicle_id, mileage, logged_by, note, recorded_at) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [vehicleId, mileage, loggedBy || null, note || null, recordedAt]
  );
  if (current == null || mileage >= current) {
    await pool.query('UPDATE vehicles SET current_mileage = $1 WHERE id = $2', [mileage, vehicleId]);
  }
  return ins.rows[0];
}

app.post('/api/vehicles/:id/mileage', asyncRoute(async (req, res) => {
  const mileage = Number(req.body.mileage);
  if (!Number.isFinite(mileage) || mileage < 0) return res.status(400).json({ error: 'Enter the odometer reading as a whole number' });
  const row = await recordMileage(Number(req.params.id), Math.round(mileage), req.body.logged_by, req.body.note, req.body.recorded_at ? new Date(req.body.recorded_at) : new Date(), req.body.force !== true);
  res.status(201).json(row);
}));

app.delete('/api/mileage/:id', asyncRoute(async (req, res) => {
  const { rows } = await pool.query('DELETE FROM mileage_log WHERE id = $1 RETURNING vehicle_id', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  // Recompute current mileage from what's left.
  const max = await pool.query('SELECT MAX(mileage) AS m FROM mileage_log WHERE vehicle_id = $1', [rows[0].vehicle_id]);
  await pool.query('UPDATE vehicles SET current_mileage = $1 WHERE id = $2', [max.rows[0].m, rows[0].vehicle_id]);
  res.json({ ok: true });
}));

// ----- Service rules -----
app.get('/api/rules', asyncRoute(async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM service_rules ORDER BY sort_order, name');
  res.json(rows);
}));

app.put('/api/rules/:id', asyncRoute(async (req, res) => {
  const b = req.body;
  const num = (v) => (v === '' || v == null ? null : Number(v));
  const { rows } = await pool.query(
    `UPDATE service_rules SET name = COALESCE($1, name), interval_miles = $2, interval_months = $3,
       soon_miles = COALESCE($4, soon_miles), soon_days = COALESCE($5, soon_days),
       resets = COALESCE($6, resets), placeholder = FALSE, sort_order = COALESCE($7, sort_order)
     WHERE id = $8 RETURNING *`,
    [b.name, num(b.interval_miles), num(b.interval_months), num(b.soon_miles), num(b.soon_days), b.resets, num(b.sort_order), req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Rule not found' });
  res.json(rows[0]);
}));

app.post('/api/rules', asyncRoute(async (req, res) => {
  const b = req.body;
  if (!b.name) return res.status(400).json({ error: 'name is required' });
  const num = (v) => (v === '' || v == null ? null : Number(v));
  const { rows } = await pool.query(
    `INSERT INTO service_rules (name, interval_miles, interval_months, soon_miles, soon_days, resets, placeholder, sort_order)
     VALUES ($1,$2,$3,COALESCE($4,500),COALESCE($5,30),COALESCE($6,'none'),FALSE,COALESCE($7,500)) RETURNING *`,
    [b.name, num(b.interval_miles), num(b.interval_months), num(b.soon_miles), num(b.soon_days), b.resets, num(b.sort_order)]
  );
  res.status(201).json(rows[0]);
}));

app.delete('/api/rules/:id', asyncRoute(async (req, res) => {
  await pool.query('DELETE FROM service_rules WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ----- Baselines (last-done for services with no logged entry) -----
app.post('/api/vehicles/:id/baseline', asyncRoute(async (req, res) => {
  const { rule_id, done_on, done_at_mileage, note } = req.body;
  if (!rule_id || !done_on) return res.status(400).json({ error: 'rule_id and done_on are required' });
  const { rows } = await pool.query(
    `INSERT INTO service_baselines (vehicle_id, rule_id, done_on, done_at_mileage, note) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [req.params.id, rule_id, done_on, done_at_mileage ? Number(done_at_mileage) : null, note || null]
  );
  res.status(201).json(rows[0]);
}));

app.delete('/api/baselines/:id', asyncRoute(async (req, res) => {
  await pool.query('DELETE FROM service_baselines WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// Static files last so /api/* is never shadowed.
app.use(express.static(__dirname));

app.use((err, _req, res, _next) => { // eslint-disable-line no-unused-vars
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Internal error' : err.message });
});

init()
  .then(() => app.listen(process.env.PORT || 3000, () => console.log('Server ready')))
  .catch((err) => { console.error(err); process.exit(1); });
