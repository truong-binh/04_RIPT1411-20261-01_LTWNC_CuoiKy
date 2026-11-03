const { Pool, types } = require('pg');

// numeric/int8 -> number; date -> chuoi YYYY-MM-DD (khong lech mui gio)
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
types.setTypeParser(1082, (v) => v);

if (!process.env.DATABASE_URL) throw new Error('Thieu DATABASE_URL trong .env');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
const query = (text, params) => pool.query(text, params);

module.exports = { pool, query };
