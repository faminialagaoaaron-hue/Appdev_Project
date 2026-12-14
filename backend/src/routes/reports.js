const router = require('express').Router();
const { pool, audit } = require('../db');
const { authenticate, allowRoles } = require('../middleware');

const categories = new Set(['Bottles', 'Electronics', 'ID cards', 'Bags', 'Keys', 'Personal items', 'School supplies', 'Other']);
const fields = 'r.id, r.item_code AS itemCode, r.user_id AS userId, r.item_type AS type, r.category, r.title, r.location, r.item_date AS date, r.description, r.status, r.created_at AS createdAt';
function validReport(body) {
  const dateParts = typeof body?.date === 'string' ? body.date.split('-').map(Number) : [];
  const parsedDate = dateParts.length === 3 ? new Date(Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2])) : null;
  const validDate = parsedDate && parsedDate.getUTCFullYear() === dateParts[0]
    && parsedDate.getUTCMonth() === dateParts[1] - 1 && parsedDate.getUTCDate() === dateParts[2];
  return body && ['lost', 'found'].includes(body.type) && categories.has(body.category)
    && typeof body.title === 'string' && body.title.trim().length > 0 && body.title.trim().length <= 70
    && typeof body.location === 'string' && body.location.trim().length > 0 && body.location.trim().length <= 120
    && typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) && validDate
    && (body.description == null || (typeof body.description === 'string' && body.description.length <= 400));
}

// Public search returns only fields needed for discovery; ownership and account details stay private.
router.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const category = typeof req.query.category === 'string' && categories.has(req.query.category) ? req.query.category : null;
    const type = ['lost', 'found'].includes(req.query.type) ? req.query.type : 'found';
    const [rows] = await pool.execute(
      `SELECT id, item_code AS itemCode, item_type AS type, category, title, location, item_date AS date, description, status, created_at AS createdAt FROM item_reports WHERE item_type = ? AND status IN ('open','under_review','possible_match') AND (? = '' OR title LIKE CONCAT('%', ?, '%') OR description LIKE CONCAT('%', ?, '%') OR location LIKE CONCAT('%', ?, '%')) AND (? IS NULL OR category = ?) ORDER BY item_date DESC, created_at DESC LIMIT 100`,
      [type, q, q, q, q, category, category]
    );
    return res.json({ reports: rows });
  } catch (error) { return next(error); }
});

router.get('/mine', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(`SELECT ${fields} FROM item_reports r WHERE r.user_id = ? ORDER BY r.created_at DESC`, [req.user.id]);
    return res.json({ reports: rows });
  } catch (error) { return next(error); }
});

router.get('/queue', authenticate, allowRoles('staff', 'admin'), async (_req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT ${fields}, u.full_name AS reporterName, u.email AS reporterEmail FROM item_reports r JOIN users u ON u.id = r.user_id WHERE r.status IN ('under_review','open','possible_match') ORDER BY r.created_at ASC`
    );
    return res.json({ reports: rows });
  } catch (error) { return next(error); }
});

router.post('/', authenticate, async (req, res, next) => {
  try {
    if (!validReport(req.body)) return res.status(400).json({ error: 'Check the item type, category, name, location, date, and description.' });
    const b = req.body;
    const [result] = await pool.execute(
      'INSERT INTO item_reports (user_id, item_type, category, title, location, item_date, description, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [req.user.id, b.type, b.category, b.title.trim(), b.location.trim(), b.date, (b.description || '').trim() || null, b.type === 'found' ? 'open' : 'under_review']
    );
    const itemCode = `${b.type === 'found' ? 'FD' : 'LS'}-${b.date.slice(0, 4)}-${String(result.insertId).padStart(6, '0')}`;
    await pool.execute('UPDATE item_reports SET item_code = ? WHERE id = ?', [itemCode, result.insertId]);
    await audit(req.user.id, 'report.created', 'item_report', result.insertId);
    const [rows] = await pool.execute(`SELECT ${fields} FROM item_reports r WHERE r.id = ?`, [result.insertId]);
    return res.status(201).json({ report: rows[0] });
  } catch (error) { return next(error); }
});

router.patch('/:id/status', authenticate, allowRoles('staff', 'admin'), async (req, res, next) => {
  try {
    const allowed = new Set(['open', 'under_review', 'possible_match', 'claimed', 'returned', 'closed', 'rejected']);
    if (!allowed.has(req.body?.status)) return res.status(400).json({ error: 'That report status is not supported.' });
    const [result] = await pool.execute('UPDATE item_reports SET status = ? WHERE id = ?', [req.body.status, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Report not found.' });
    await audit(req.user.id, 'report.status_changed', 'item_report', req.params.id);
    return res.json({ message: 'Report status updated.' });
  } catch (error) { return next(error); }
});

router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const [result] = await pool.execute('DELETE FROM item_reports WHERE id = ? AND user_id = ? AND status IN (\'under_review\', \'open\')', [req.params.id, req.user.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Report not found or it can no longer be removed.' });
    await audit(req.user.id, 'report.deleted', 'item_report', req.params.id);
    return res.status(204).end();
  } catch (error) { return next(error); }
});

module.exports = router;
