const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { db } = require('../src/config');

(async () => {
  const connection = await mysql.createConnection({ ...db, database: undefined, multipleStatements: true });
  try {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
    await connection.query(sql);
    const [columns] = await connection.query("SHOW COLUMNS FROM item_reports LIKE 'item_code'");
    if (!columns.length) await connection.query('ALTER TABLE item_reports ADD COLUMN item_code VARCHAR(32) NULL UNIQUE');
    const [missingCodes] = await connection.query("SELECT id, item_type, item_date FROM item_reports WHERE item_code IS NULL OR item_code = ''");
    for (const row of missingCodes) {
      const prefix = row.item_type === 'found' ? 'FD' : 'LS';
      const code = `${prefix}-${String(row.item_date).slice(0, 4)}-${String(row.id).padStart(6, '0')}`;
      await connection.execute('UPDATE item_reports SET item_code = ? WHERE id = ?', [code, row.id]);
    }
    console.log('Foundly database schema created.');
  } finally { await connection.end(); }
})().catch((error) => { console.error('Database setup failed:', error.message); process.exitCode = 1; });
