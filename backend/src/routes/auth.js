const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool, audit } = require('../db');
const { jwtSecret, jwtExpiresIn } = require('../config');
const { authenticate } = require('../middleware');

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password, privacyConsent, imageConsent = false } = req.body || {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) return res.status(400).json({ error: 'Enter a name between 2 and 100 characters.' });
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    if (privacyConsent !== true) return res.status(400).json({ error: 'Consent to the account and report data notice is required.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      'INSERT INTO users (full_name, email, password_hash, core_consent_at, photo_analysis_consent) VALUES (?, ?, ?, CURRENT_TIMESTAMP, ?)',
      [name.trim(), email.trim().toLowerCase(), passwordHash, imageConsent === true]
    );
    await audit(result.insertId, 'account.registered', 'user', result.insertId);
    return res.status(201).json({ user: { id: result.insertId, name: name.trim(), email: email.trim().toLowerCase(), role: 'member' } });
  } catch (error) { return next(error); }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Email and password are required.' });
    const [rows] = await pool.execute('SELECT id, full_name, email, password_hash, role FROM users WHERE email = ? LIMIT 1', [email.trim().toLowerCase()]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
    const publicUser = { id: user.id, name: user.full_name, email: user.email, role: user.role };
    const token = jwt.sign(publicUser, jwtSecret, { expiresIn: jwtExpiresIn });
    await audit(user.id, 'account.login', 'user', user.id);
    return res.json({ token, user: publicUser });
  } catch (error) { return next(error); }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT id, full_name AS name, email, role FROM users WHERE id = ?', [req.user.id]);
    if (!rows[0]) return res.status(401).json({ error: 'Account not found.' });
    return res.json({ user: rows[0] });
  } catch (error) { return next(error); }
});

module.exports = router;
