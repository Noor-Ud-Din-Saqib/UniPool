const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'unipool',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'unipool',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
});

module.exports = pool;
