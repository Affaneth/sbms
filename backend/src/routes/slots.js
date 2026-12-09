const express = require('express');
const db = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const conditions = [];
  const params = [];
  if (req.query.date) {
    conditions.push("date(start_time) = date(?)");
    params.push(req.query.date);
  }
  if (req.query.resource) {
    conditions.push('resource = ?');
    params.push(req.query.resource);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const slots = db.prepare(`
    SELECT s.*, u.name AS manager_name,
      CASE WHEN s.status = 'AVAILABLE' THEN 1 ELSE 0 END AS is_available
    FROM slots s JOIN users u ON u.id = s.created_by
    ${where}
    ORDER BY s.start_time ASC
  `).all(...params);
  res.json({ slots });
});

router.post('/', authorize('MANAGER'), (req, res) => {
  const { resource, startTime, endTime } = req.body || {};
  if (!resource?.trim() || !startTime || !endTime) {
    return res.status(400).json({ message: 'Resource, startTime and endTime are required.' });
  }
  const start = new Date(startTime);
  const end = new Date(endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return res.status(400).json({ message: 'Provide valid dates; end time must be after start time.' });
  }
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  try {
    const create = db.transaction(() => {
      const overlap = db.prepare(`
        SELECT id FROM slots
        WHERE resource = ?
          AND start_time < ?
          AND end_time > ?
        LIMIT 1
      `).get(resource.trim(), endIso, startIso);
      if (overlap) return { conflict: true };
      const result = db.prepare(`
        INSERT INTO slots (resource, start_time, end_time, created_by)
        VALUES (?, ?, ?, ?)
      `).run(resource.trim(), startIso, endIso, req.user.id);
      return { slot: db.prepare('SELECT * FROM slots WHERE id = ?').get(result.lastInsertRowid) };
    });
    const result = create.immediate();
    if (result.conflict) return res.status(409).json({ message: 'This slot overlaps an existing slot for the same resource.' });
    res.status(201).json({ slot: result.slot });
  } catch (error) { res.status(500).json({ message: 'Could not create slot.' }); }
});

function updateStatus(status) {
  return (req, res) => {
    const slot = db.prepare('SELECT * FROM slots WHERE id = ?').get(req.params.id);
    if (!slot) return res.status(404).json({ message: 'Slot not found.' });
    if (slot.status === 'BOOKED') return res.status(409).json({ message: 'A booked slot cannot be blocked or unblocked.' });
    db.prepare('UPDATE slots SET status = ? WHERE id = ?').run(status, slot.id);
    res.json({ slot: db.prepare('SELECT * FROM slots WHERE id = ?').get(slot.id) });
  };
}
router.patch('/:id/block', authorize('MANAGER'), updateStatus('BLOCKED'));
router.patch('/:id/unblock', authorize('MANAGER'), updateStatus('AVAILABLE'));

module.exports = router;
