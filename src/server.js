const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const client = require('prom-client');
const pool = require('./config/database');
const migrate = require('./config/migrate');
const { version } = require('../package.json');
const app = express();
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
client.collectDefaultMetrics();
const requests = new client.Counter({ name: 'unipool_http_requests_total', help: 'HTTP requests', labelNames: ['method', 'route', 'status'] });
const errors = new client.Counter({ name: 'unipool_http_errors_total', help: 'HTTP 5xx errors', labelNames: ['route'] });
const duration = new client.Histogram({ name: 'unipool_http_request_duration_seconds', help: 'HTTP request duration', labelNames: ['method', 'route'], buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5] });
app.use((req, res, next) => { const end = duration.startTimer({ method: req.method, route: req.path }); res.on('finish', () => { const route = req.route?.path || req.path; end({ route }); requests.inc({ method: req.method, route, status: res.statusCode }); if (res.statusCode >= 500) errors.inc({ route }); }); next(); });
const validText = (v, max = 120) => typeof v === 'string' && !!v.trim() && v.trim().length <= max;
const int = v => Number.isInteger(Number(v)) && Number(v) > 0;
const today = () => new Date().toISOString().slice(0, 10);
const validDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v && v >= today();
const validTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const fail = (res, status, error) => res.status(status).json({ error });
const log = (event, data = {}) => console.log(JSON.stringify({ time: new Date().toISOString(), event, ...data }));
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/' };
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
function auth(req, res, next) { try { if (!process.env.JWT_SECRET) return fail(res, 503, 'Authentication not configured'); const token = req.cookies.unipool_token; if (!token) return fail(res, 401, 'Login required'); req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }); next(); } catch { fail(res, 401, 'Login required'); } }
function optionalAuth(req, res, next) { try { if (req.cookies.unipool_token && process.env.JWT_SECRET) req.user = jwt.verify(req.cookies.unipool_token, process.env.JWT_SECRET, { algorithms: ['HS256'] }); } catch {} next(); }
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, university: u.university });
async function currentUser(id) { const [[u]] = await pool.execute('SELECT id,name,email,phone,university FROM users WHERE id=?', [id]); return u; }
const rideFields = r => validText(r.start_location) && validText(r.destination) && validDate(r.travel_date) && validTime(r.departure_time) && int(r.total_seats) && Number(r.total_seats) <= 8 && Number.isFinite(Number(r.price_per_seat)) && Number(r.price_per_seat) >= 0 && Number(r.price_per_seat) <= 999999 && validText(r.vehicle_details) && (!r.description || validText(r.description, 1000));

app.get('/health', wrap(async (req, res) => { await pool.query('SELECT 1'); res.json({ status: 'ok', version }); }));
app.get('/metrics', wrap(async (req, res) => res.type(client.register.contentType).send(await client.register.metrics())));
app.get('/api/version', (req, res) => res.json({ version, label: process.env.VERSION_LABEL || `UniPool - Version ${version}` }));
app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, email, phone, university, password, confirm_password } = req.body;
  if (!validText(name) || !validText(phone, 30) || !validText(university) || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== 'string' || password.length < 8 || password.length > 72 || password !== confirm_password) return fail(res, 400, 'Invalid registration details');
  const normalized = email.trim().toLowerCase();
  const [existing] = await pool.execute('SELECT id FROM users WHERE email=?', [normalized]);
  if (existing.length) return fail(res, 409, 'Email already registered');
  try { const hash = await bcrypt.hash(password, 12); const [result] = await pool.execute('INSERT INTO users (name,email,phone,university,password_hash) VALUES (?,?,?,?,?)', [name.trim(), normalized, phone.trim(), university.trim(), hash]); res.status(201).json({ id: result.insertId, message: 'Registered. Please log in.' }); }
  catch (e) { if (e.code === 'ER_DUP_ENTRY') return fail(res, 409, 'Email already registered'); throw e; }
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  if (!validText(req.body.email, 254) || !validText(req.body.password, 72) || !process.env.JWT_SECRET) return fail(res, 400, 'Invalid login or server configuration');
  const [[u]] = await pool.execute('SELECT * FROM users WHERE email=?', [req.body.email.trim().toLowerCase()]);
  if (!u || !(await bcrypt.compare(req.body.password, u.password_hash))) return fail(res, 401, 'Invalid email or password');
  const token = jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '12h', algorithm: 'HS256' });
  res.cookie('unipool_token', token, { ...cookieOptions, maxAge: 12 * 60 * 60 * 1000 }).json({ user: publicUser(u) });
}));
app.post('/api/auth/logout', (req, res) => res.clearCookie('unipool_token', cookieOptions).json({ message: 'Logged out' }));
app.get('/api/auth/me', auth, wrap(async (req, res) => { const u = await currentUser(req.user.id); if (!u) return fail(res, 401, 'Account not found'); res.json(u); }));
app.get('/api/users/profile', auth, wrap(async (req, res) => { const u = await currentUser(req.user.id); if (!u) return fail(res, 404, 'Account not found'); res.json(u); }));
app.put('/api/users/profile', auth, wrap(async (req, res) => { const { name, phone, university } = req.body; if (!validText(name) || !validText(phone, 30) || !validText(university)) return fail(res, 400, 'Invalid profile details'); const conn=await pool.getConnection(); try { await conn.beginTransaction(); await conn.execute('UPDATE users SET name=?,phone=?,university=? WHERE id=?', [name.trim(), phone.trim(), university.trim(), req.user.id]); await conn.execute('UPDATE rides SET driver_name=?,driver_phone=? WHERE driver_id=?',[name.trim(),phone.trim(),req.user.id]); await conn.execute('UPDATE bookings SET passenger_name=?,passenger_phone=? WHERE passenger_id=?',[name.trim(),phone.trim(),req.user.id]); await conn.commit(); res.json(await currentUser(req.user.id)); } catch(e) { await conn.rollback(); throw e; } finally { conn.release(); } }));

app.get('/api/rides', optionalAuth, wrap(async (req, res) => {
  const { start, destination, date } = req.query;
  if ((start && !validText(start)) || (destination && !validText(destination)) || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) return fail(res, 400, 'Invalid filters');
  let sql = "SELECT r.id,r.driver_id,r.driver_name,r.start_location,r.destination,r.travel_date,r.departure_time,r.available_seats,r.total_seats,r.price_per_seat,r.vehicle_details,r.description,r.status FROM rides r WHERE r.status='active' AND r.driver_id IS NOT NULL AND r.available_seats>0 AND r.travel_date>=CURDATE()";
  const args = [];
  if (req.user) { sql += ' AND (r.driver_id IS NULL OR r.driver_id<>?)'; args.push(req.user.id); }
  if (start) { sql += ' AND LOWER(r.start_location) LIKE LOWER(?)'; args.push(`%${start.trim()}%`); }
  if (destination) { sql += ' AND LOWER(r.destination) LIKE LOWER(?)'; args.push(`%${destination.trim()}%`); }
  if (date) { sql += ' AND r.travel_date=?'; args.push(date); }
  const [rows] = await pool.execute(sql + ' ORDER BY r.travel_date,r.departure_time,r.id', args); res.json(rows);
}));
app.get('/api/rides/locations', wrap(async (req, res) => {
  const where = "WHERE status='active' AND driver_id IS NOT NULL AND available_seats>0 AND travel_date>=CURDATE()";
  const [[starts], [destinations]] = await Promise.all([
    pool.query(`SELECT DISTINCT start_location AS name FROM rides ${where} ORDER BY name LIMIT 100`),
    pool.query(`SELECT DISTINCT destination AS name FROM rides ${where} ORDER BY name LIMIT 100`)
  ]);
  res.json({ starts: starts.map(row => row.name), destinations: destinations.map(row => row.name) });
}));
app.get('/api/rides/my', auth, wrap(async (req, res) => { const [rows] = await pool.execute('SELECT * FROM rides WHERE driver_id=? ORDER BY created_at DESC', [req.user.id]); res.json(rows); }));
app.post('/api/rides', auth, wrap(async (req, res) => {
  const r = req.body; if (!rideFields(r)) return fail(res, 400, 'Invalid ride details');
  const u = await currentUser(req.user.id); if (!u) return fail(res, 401, 'Account not found');
  const seats = Number(r.total_seats);
  const [result] = await pool.execute('INSERT INTO rides (driver_id,driver_name,driver_phone,start_location,destination,travel_date,departure_time,total_seats,available_seats,price_per_seat,vehicle_details,description,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', [u.id,u.name,u.phone,r.start_location.trim(),r.destination.trim(),r.travel_date,r.departure_time,seats,seats,Number(r.price_per_seat),r.vehicle_details.trim(),r.description?.trim() || null,'active']);
  log('ride_created', { ride_id: result.insertId, driver_id: u.id }); res.status(201).json({ id: result.insertId });
}));
app.get('/api/rides/:id', optionalAuth, wrap(async (req, res) => { if (!int(req.params.id)) return fail(res, 400, 'Invalid ride ID'); const [[r]] = await pool.execute('SELECT r.*,u.name AS account_driver_name,u.phone AS account_driver_phone FROM rides r LEFT JOIN users u ON r.driver_id=u.id WHERE r.id=?', [req.params.id]); if (!r) return fail(res, 404, 'Ride not found'); if (!req.user || req.user.id !== r.driver_id) { delete r.driver_phone; if (!req.user) delete r.account_driver_phone; } res.json(r); }));
app.put('/api/rides/:id', auth, wrap(async (req, res) => {
  const r = req.body; if (!int(req.params.id) || !rideFields(r)) return fail(res, 400, 'Invalid ride details');
  const conn = await pool.getConnection(); try { await conn.beginTransaction(); const [[ride]] = await conn.execute('SELECT * FROM rides WHERE id=? FOR UPDATE', [req.params.id]); if (!ride) { await conn.rollback(); return fail(res,404,'Ride not found'); } if (ride.driver_id !== req.user.id) { await conn.rollback(); return fail(res,403,'Not your ride'); } if (ride.status !== 'active') { await conn.rollback(); return fail(res,409,'Ride is not active'); }
    const accepted = ride.total_seats - ride.available_seats; if (Number(r.total_seats) < accepted) { await conn.rollback(); return fail(res,409,'Cannot remove accepted seats'); }
    await conn.execute('UPDATE rides SET start_location=?,destination=?,travel_date=?,departure_time=?,total_seats=?,available_seats=?,price_per_seat=?,vehicle_details=?,description=? WHERE id=?', [r.start_location.trim(),r.destination.trim(),r.travel_date,r.departure_time,Number(r.total_seats),Number(r.total_seats)-accepted,Number(r.price_per_seat),r.vehicle_details.trim(),r.description?.trim() || null,ride.id]); await conn.commit(); res.json({ id: ride.id });
  } catch(e) { await conn.rollback(); throw e; } finally { conn.release(); }
}));
app.delete('/api/rides/:id', auth, wrap(async (req, res) => { if (!int(req.params.id)) return fail(res,400,'Invalid ride ID'); const [result] = await pool.execute("UPDATE rides SET status='cancelled' WHERE id=? AND driver_id=? AND status='active'", [req.params.id,req.user.id]); if (!result.affectedRows) return fail(res,404,'Active ride not found or not yours'); res.json({ status: 'cancelled' }); }));

app.post('/api/rides/:id/join', auth, wrap(async (req, res) => {
  const seats = Number(req.body.seats_requested); if (!int(req.params.id) || !int(seats) || seats > 8 || (req.body.message && !validText(req.body.message, 500))) return fail(res,400,'Invalid booking details');
  const conn = await pool.getConnection(); try { await conn.beginTransaction(); const [[r]] = await conn.execute('SELECT * FROM rides WHERE id=? FOR UPDATE', [req.params.id]);
    if (!r || !r.driver_id || r.status !== 'active' || r.travel_date < today() || r.available_seats < seats) { await conn.rollback(); return fail(res,409,'Ride unavailable or insufficient seats'); }
    if (r.driver_id === req.user.id) { await conn.rollback(); return fail(res,403,'Cannot book your own ride'); }
    const [[duplicate]] = await conn.execute("SELECT id FROM bookings WHERE ride_id=? AND passenger_id=? AND status IN ('pending','accepted') LIMIT 1", [r.id,req.user.id]); if (duplicate) { await conn.rollback(); return fail(res,409,'Active request already exists'); }
    const u = await currentUser(req.user.id); const [result] = await conn.execute("INSERT INTO bookings (ride_id,passenger_id,passenger_name,passenger_phone,seats_requested,message,status) VALUES (?,?,?,?,?,?,'pending')", [r.id,u.id,u.name,u.phone,seats,req.body.message?.trim() || null]); await conn.commit(); log('booking_requested',{booking_id:result.insertId,ride_id:r.id}); res.status(201).json({ id:result.insertId,status:'pending' });
  } catch(e) { await conn.rollback(); throw e; } finally { conn.release(); }
}));
app.get('/api/bookings/my', auth, wrap(async (req, res) => { const [rows] = await pool.execute('SELECT b.*,r.driver_name,r.driver_phone,r.start_location,r.destination,r.travel_date,r.departure_time,r.price_per_seat,r.vehicle_details,r.status AS ride_status FROM bookings b JOIN rides r ON b.ride_id=r.id WHERE b.passenger_id=? ORDER BY b.created_at DESC', [req.user.id]); res.json(rows); }));
app.get('/api/bookings/requests', auth, wrap(async (req, res) => { const [rows] = await pool.execute('SELECT b.*,r.start_location,r.destination,r.travel_date,r.departure_time,r.price_per_seat,r.status AS ride_status FROM bookings b JOIN rides r ON b.ride_id=r.id WHERE r.driver_id=? ORDER BY b.created_at DESC', [req.user.id]); res.json(rows); }));
async function changeRequest(req,res,action) { if (!int(req.params.id)) return fail(res,400,'Invalid booking ID'); const conn = await pool.getConnection(); try { await conn.beginTransaction(); const [[b]] = await conn.execute('SELECT * FROM bookings WHERE id=? FOR UPDATE', [req.params.id]); if (!b) { await conn.rollback(); return fail(res,404,'Booking not found'); } const [[r]] = await conn.execute('SELECT * FROM rides WHERE id=? FOR UPDATE', [b.ride_id]); if (r.driver_id !== req.user.id) { await conn.rollback(); return fail(res,403,'Not your ride'); } if (b.status !== 'pending' || r.status !== 'active' || r.travel_date < today()) { await conn.rollback(); return fail(res,409,'Request cannot be changed'); } if (action === 'accepted' && r.available_seats < b.seats_requested) { await conn.rollback(); return fail(res,409,'Insufficient seats'); } await conn.execute('UPDATE bookings SET status=? WHERE id=?',[action,b.id]); if (action === 'accepted') await conn.execute('UPDATE rides SET available_seats=available_seats-? WHERE id=?',[b.seats_requested,r.id]); await conn.commit(); log('booking_'+action,{booking_id:b.id}); res.json({status:action}); } catch(e) { await conn.rollback(); throw e; } finally { conn.release(); } }
app.put('/api/bookings/:id/accept', auth, wrap((req,res)=>changeRequest(req,res,'accepted')));
app.put('/api/bookings/:id/reject', auth, wrap((req,res)=>changeRequest(req,res,'rejected')));
app.put('/api/bookings/:id/cancel', auth, wrap(async (req,res) => { if (!int(req.params.id)) return fail(res,400,'Invalid booking ID'); const conn=await pool.getConnection(); try { await conn.beginTransaction(); const [[b]]=await conn.execute('SELECT * FROM bookings WHERE id=? FOR UPDATE',[req.params.id]); if (!b) { await conn.rollback(); return fail(res,404,'Booking not found'); } if (b.passenger_id!==req.user.id) { await conn.rollback(); return fail(res,403,'Not your booking'); } if (!['pending','accepted'].includes(b.status)) { await conn.rollback(); return fail(res,409,'Booking cannot be cancelled'); } const [[r]]=await conn.execute('SELECT * FROM rides WHERE id=? FOR UPDATE',[b.ride_id]); await conn.execute("UPDATE bookings SET status='cancelled' WHERE id=?",[b.id]); if (b.status==='accepted') await conn.execute('UPDATE rides SET available_seats=available_seats+? WHERE id=?',[b.seats_requested,r.id]); await conn.commit(); res.json({status:'cancelled'}); } catch(e) { await conn.rollback(); throw e; } finally { conn.release(); } }));
app.get('/api/bookings', auth, (req,res) => fail(res,410,'Use /api/bookings/my or /api/bookings/requests'));
app.use((err,req,res,next)=>{ log('api_error',{path:req.path,error:err.message}); fail(res,500,'Internal server error'); });
if (require.main === module) { if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) { console.error('JWT_SECRET must contain at least 32 characters'); process.exit(1); } const port=Number(process.env.PORT||3000); migrate().then(()=>{ log('database_connected'); app.listen(port,'0.0.0.0',()=>log('application_started',{port,version})); }).catch(e=>{ console.error('Database migration failed:',e); process.exit(1); }); }
module.exports = app;
