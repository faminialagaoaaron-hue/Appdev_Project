const router = require('express').Router();
const { pool, audit } = require('../db');
const { authenticate, allowRoles } = require('../middleware');

router.get('/mine', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      'SELECT c.id, c.report_id AS reportId, r.item_code AS itemCode, r.title, r.location, c.ownership_details AS ownershipDetails, c.status, c.review_note AS reviewNote, c.created_at AS createdAt FROM claims c JOIN item_reports r ON r.id = c.report_id WHERE c.claimant_id = ? ORDER BY c.created_at DESC',
      [req.user.id]
    );
    return res.json({ claims: rows });
  } catch (error) { return next(error); }
});

router.get('/queue', authenticate, allowRoles('staff', 'admin'), async (_req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT c.id, c.report_id AS reportId, r.item_code AS itemCode, r.title, r.location, c.ownership_details AS ownershipDetails, c.status, c.created_at AS createdAt, u.full_name AS claimantName, u.email AS claimantEmail FROM claims c JOIN item_reports r ON r.id = c.report_id JOIN users u ON u.id = c.claimant_id WHERE c.status IN ('pending','under_review') ORDER BY c.created_at ASC`
    );
    return res.json({ claims: rows });
  } catch (error) { return next(error); }
});

router.post('/', authenticate, async (req, res, next) => {
  try {
    const reportId = Number(req.body?.reportId);
    const details = req.body?.ownershipDetails;
    if (!Number.isSafeInteger(reportId) || reportId < 1 || typeof details !== 'string' || details.trim().length < 10 || details.trim().length > 500) {
      return res.status(400).json({ error: 'Choose an item and provide ownership details between 10 and 500 characters.' });
    }
    const [reports] = await pool.execute('SELECT id FROM item_reports WHERE id = ? AND item_type = \'found\' AND status IN (\'open\', \'possible_match\')', [reportId]);
    if (!reports.length) return res.status(404).json({ error: 'That found item is not available for a claim.' });
    const [result] = await pool.execute('INSERT INTO claims (report_id, claimant_id, ownership_details) VALUES (?, ?, ?)', [reportId, req.user.id, details.trim()]);
    await audit(req.user.id, 'claim.created', 'claim', result.insertId);
    const [items] = await pool.execute('SELECT item_code AS itemCode FROM item_reports WHERE id = ?', [reportId]);
    return res.status(201).json({ claim: { id: result.insertId, reportId, itemCode: items[0].itemCode, status: 'pending' } });
  } catch (error) { return next(error); }
});

router.patch('/:id/review', authenticate, allowRoles('staff', 'admin'), async (req, res, next) => {
  try {
    const { status, note = '' } = req.body || {};
    const allowed = new Set(['under_review', 'approved', 'declined', 'pickup_arranged', 'completed']);
    if (!allowed.has(status) || typeof note !== 'string' || note.length > 500) return res.status(400).json({ error: 'Check the review status and note.' });
    const [result] = await pool.execute(
      'UPDATE claims SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?',
      [status, note.trim() || null, req.user.id, req.params.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Claim not found.' });
    await audit(req.user.id, 'claim.reviewed', 'claim', req.params.id);
    return res.json({ message: 'Claim review saved. Staff must verify ownership and arrange supervised pickup.' });
  } catch (error) { return next(error); }
});

module.exports = router;
