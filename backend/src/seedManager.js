require('dotenv').config();
if (!process.env.JWT_SECRET) {
  console.error('Set JWT_SECRET in backend/.env before seeding.');
  process.exit(1);
}
const bcrypt = require('bcryptjs');
const db = require('./config/database');

(async () => {
  const name = process.env.MANAGER_NAME || 'System Manager';
  const email = (process.env.MANAGER_EMAIL || 'manager@example.com').toLowerCase();
  const password = process.env.MANAGER_PASSWORD || '';
  if (password.length < 8) {
    console.error('MANAGER_PASSWORD must be at least 8 characters. Set it in .env.');
    process.exit(1);
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    console.log(`Manager account already exists: ${email}`);
    process.exit(0);
  }
  const hash = await bcrypt.hash(password, 12);
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name, email, hash, 'MANAGER');
  console.log(`Manager created: ${email}`);
  process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
