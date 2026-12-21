const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { signToken, requireAuth } = require('../middleware/auth');
const { getActiveSubscription } = require('../middleware/subscription');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, expected] = (stored || '').split(':');
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expected, 'hex');
  if (actual.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actual, expectedBuf);
}

router.post('/register', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { full_name, email, password, package_code = 'starter' } = req.body;
    if (!full_name || !email || !password || password.length < 8) {
      return res.status(400).json({ error: 'Name, valid email, and 8+ char password are required.' });
    }

    const pkgRes = await client.query(
      'SELECT id FROM packages WHERE code = $1 AND is_active = TRUE',
      [package_code]
    );
    if (!pkgRes.rows[0]) {
      return res.status(400).json({ error: 'Selected package does not exist.' });
    }

    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES ($1, LOWER($2), $3, 'owner')
       RETURNING id, full_name, email, role`,
      [full_name.trim(), email.trim(), hashPassword(password)]
    );
    const user = rows[0];

    await client.query(
      `INSERT INTO subscriptions (user_id, package_id, status, billing_cycle)
       VALUES ($1, $2, 'active', 'monthly')`,
      [user.id, pkgRes.rows[0].id]
    );
    await client.query('COMMIT');

    const token = signToken({ userId: user.id, role: user.role });
    const subscription = await getActiveSubscription(user.id);
    res.status(201).json({ token, user, subscription });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email is already registered.' });
    }
    next(err);
  } finally {
    client.release();
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const { rows } = await pool.query(
      'SELECT id, full_name, email, password_hash, role FROM users WHERE email = LOWER($1)',
      [email || '']
    );
    const user = rows[0];
    if (!user || !verifyPassword(password || '', user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken({ userId: user.id, role: user.role });
    const subscription = await getActiveSubscription(user.id);
    res.json({
      token,
      user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role },
      subscription
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const subscription = await getActiveSubscription(req.user.id);
    res.json({ user: req.user, subscription });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
