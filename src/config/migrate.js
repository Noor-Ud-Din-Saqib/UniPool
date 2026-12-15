const pool = require('./database');

async function migrate() {
  const db = process.env.DB_NAME || 'unipool';
  await pool.query(`CREATE TABLE IF NOT EXISTS users (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL, email VARCHAR(254) NOT NULL UNIQUE, phone VARCHAR(30) NOT NULL, university VARCHAR(120) NOT NULL, password_hash VARCHAR(255) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  async function column(table, name, ddl) {
    const [rows] = await pool.execute('SELECT 1 FROM information_schema.columns WHERE table_schema=? AND table_name=? AND column_name=?', [db, table, name]);
    if (!rows.length) await pool.query(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
  await column('rides', 'driver_id', 'driver_id BIGINT UNSIGNED NULL');
  await column('bookings', 'passenger_id', 'passenger_id BIGINT UNSIGNED NULL');
  await column('bookings', 'message', 'message VARCHAR(500) NULL');
  await pool.query("ALTER TABLE rides MODIFY status ENUM('active','cancelled','completed') NOT NULL DEFAULT 'active'");
  await pool.query("ALTER TABLE bookings MODIFY status ENUM('confirmed','pending','accepted','rejected','cancelled') NOT NULL DEFAULT 'pending'");
  await pool.query("UPDATE bookings SET status='accepted' WHERE status='confirmed'");
  async function index(table, name, ddl) {
    const [rows] = await pool.execute('SELECT 1 FROM information_schema.statistics WHERE table_schema=? AND table_name=? AND index_name=?', [db, table, name]);
    if (!rows.length) await pool.query(`ALTER TABLE ${table} ADD ${ddl}`);
  }
  await index('rides', 'idx_driver_id', 'INDEX idx_driver_id (driver_id)');
  await index('bookings', 'idx_passenger_id', 'INDEX idx_passenger_id (passenger_id)');
  await index('bookings', 'idx_booking_passenger_ride', 'INDEX idx_booking_passenger_ride (passenger_id, ride_id, status)');
  async function foreign(table, name, ddl) {
    const [rows] = await pool.execute('SELECT 1 FROM information_schema.table_constraints WHERE table_schema=? AND table_name=? AND constraint_name=?', [db, table, name]);
    if (!rows.length) await pool.query(`ALTER TABLE ${table} ADD ${ddl}`);
  }
  await foreign('rides', 'fk_driver', 'CONSTRAINT fk_driver FOREIGN KEY (driver_id) REFERENCES users(id)');
  await foreign('bookings', 'fk_passenger', 'CONSTRAINT fk_passenger FOREIGN KEY (passenger_id) REFERENCES users(id)');
}
module.exports = migrate;
