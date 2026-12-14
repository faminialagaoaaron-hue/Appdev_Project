const mysql = require('mysql2/promise');
const { db } = require('./config');

const pool = mysql.createPool({ ...db, waitForConnections: true, connectionLimit: 10, queueLimit: 0, dateStrings: true });

async function audit(actorId, action, entityType, entityId) {
  await pool.execute(
    'INSERT INTO audit_events (actor_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)',
    [actorId || null, action, entityType, entityId || null]
  );
}

module.exports = { pool, audit };
