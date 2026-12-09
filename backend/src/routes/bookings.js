const express = require('express');
const db = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.post('/', authorize('USER'), (req, res) => {
  const slotId = Number(req.body?.slotId);
  if (!Number.isInteger(slotId) || slotId < 1) {
    return res.status(400).json({ message: 'A valid slotId is required.' });
  }
  try {
    const book = db.transaction(() => {
      const slot = db.prepare('SELECT * FROM slots WHERE id = ?').get(slotId);
      if (!slot) return { error: 'Slot not found.', code: 404 };
      if (slot.status !== 'AVAILABLE') return { error: 'This slot is no longer available.', code: 409 };

      // Conditional update ensures that only one concurrent request can claim this slot.
      const update = db.prepare(
        "UPDATE slots SET status = 'BOOKED' WHERE id = ? AND status = 'AVAILABLE'"
      ).run(slotId);
      if (update.changes !== 1) return { error: 'This slot has already been booked.', code: 409 };

      const insert = db.prepare(
        "INSERT INTO bookings (slot_id, user_id, status) VALUES (?, ?, 'CONFIRMED')"
      ).run(slotId, req.user.id);
      return { booking: db.prepare(`
        SELECT b.id, b.status, b.booked_at, s.id AS slot_id, s.resource,
               s.start_time, s.end_time, u.name AS user_name, u.email AS user_email
        FROM bookings b JOIN slots s ON s.id = b.slot_id
        JOIN users u ON u.id = b.user_id WHERE b.id = ?
      `).get(insert.lastInsertRowid) };
    });
    const result = book.immediate();
    if (result.error) return res.status(result.code).json({ message: result.error });
    res.status(201).json({ booking: result.booking });
  } catch (error) {
    res.status(500).json({ message: 'Booking could not be completed.' });
  }
});

router.get('/me', authorize('USER'), (req, res) => {
  const bookings = db.prepare(`
    SELECT b.id, b.status, b.booked_at, s.id AS slot_id, s.resource,
           s.start_time, s.end_time
    FROM bookings b JOIN slots s ON s.id = b.slot_id
    WHERE b.user_id = ? ORDER BY b.booked_at DESC
  `).all(req.user.id);
  res.json({ bookings });
});

router.get('/', authorize('MANAGER'), (req, res) => {
  const bookings = db.prepare(`
    SELECT b.id, b.status, b.booked_at, s.id AS slot_id, s.resource,
           s.start_time, s.end_time, u.name AS user_name, u.email AS user_email
    FROM bookings b JOIN slots s ON s.id = b.slot_id
    JOIN users u ON u.id = b.user_id
    ORDER BY b.booked_at DESC
  `).all();
  res.json({ bookings });
});

module.exports = router;
