const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

(async () => {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const name = (await rl.question('Staff full name: ')).trim();
    const email = (await rl.question('Staff email: ')).trim().toLowerCase();
    const password = await rl.question('Temporary password (min 12 characters): ');
    const role = (await rl.question('Role (staff/admin) [staff]: ')).trim() || 'staff';
    if (name.length < 2 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 72 || !['staff', 'admin'].includes(role)) {
      throw new Error('Invalid name, email, password length, or role.');
    }
    const hash = await bcrypt.hash(password, 12);
    await pool.execute('INSERT INTO users (full_name, email, password_hash, role, core_consent_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)', [name, email, hash, role]);
    console.log(`${role} account created for ${email}.`);
  } finally { rl.close(); await pool.end(); }
})().catch((error) => { console.error('Staff account was not created:', error.message); process.exitCode = 1; });
