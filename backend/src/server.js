const express = require('express');
const path = require('node:path');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const { pool } = require('./db');
const authRoutes = require('./routes/auth');
const reportRoutes = require('./routes/reports');
const claimRoutes = require('./routes/claims');
const { authenticate } = require('./middleware');

const app = express();
const frontendOrigins = new Set(config.frontendOrigin.split(',').map((origin) => origin.trim()));
if (config.nodeEnv !== 'production') {
  frontendOrigins.add('http://localhost:4173');
  frontendOrigins.add('http://127.0.0.1:4173');
}
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: (origin, callback) => callback(null, !origin || frontendOrigins.has(origin)), methods: ['GET', 'POST', 'PATCH', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '32kb' }));
app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', database: 'connected' }); }
  catch { res.status(503).json({ status: 'unavailable', database: 'disconnected' }); }
});
app.get('/api/stats', async (_req, res) => {
  try {
    const [[foundRows], [returnedRows], [waitingRows]] = await Promise.all([
      pool.execute("SELECT COUNT(*) AS total FROM item_reports WHERE item_type='found' AND item_date >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND status <> 'rejected'"),
      pool.execute("SELECT COUNT(*) AS total FROM item_reports WHERE status='returned'"),
      pool.execute("SELECT COUNT(*) AS total FROM item_reports WHERE item_type='found' AND status IN ('open','possible_match')")
    ]);
    res.json({ foundThisWeek: foundRows[0].total, returned: returnedRows[0].total, waiting: waitingRows[0].total });
  } catch { res.status(503).json({ error: 'Statistics are temporarily unavailable.' }); }
});
app.use('/api/auth', authRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/claims', claimRoutes);
app.get('/api/me', authenticate, (req, res) => res.json({ user: req.user }));
app.use(express.static(path.join(__dirname, '../../frontend')));
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'That API route was not found.' });
  return res.status(404).send('Page not found.');
});
app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That record already exists.' });
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

app.listen(config.port, () => console.log(`Foundly API listening on http://127.0.0.1:${config.port}`));
