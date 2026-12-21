const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { getActiveSubscription } = require('../middleware/subscription');

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM packages WHERE is_active = TRUE ORDER BY monthly_price_inr ASC'
    );
    res.json({ packages: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/current', requireAuth, async (req, res, next) => {
  try {
    const subscription = await getActiveSubscription(req.user.id);
    res.json({ subscription });
  } catch (err) {
    next(err);
  }
});

router.post('/subscribe', requireAuth, async (req, res, next) => {
  try {
    const { package_code, billing_cycle = 'monthly', provider_ref = null } = req.body;
    const pkgRes = await pool.query(
      'SELECT * FROM packages WHERE code = $1 AND is_active = TRUE',
      [package_code]
    );
    const pkg = pkgRes.rows[0];
    if (!pkg) return res.status(404).json({ error: 'Package not found.' });

    const intervalDays = billing_cycle === 'annual' ? 365 : 30;
    await pool.query(
      `UPDATE subscriptions SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND status = 'active'`,
      [req.user.id]
    );

    const { rows } = await pool.query(
      `INSERT INTO subscriptions
        (user_id, package_id, status, billing_cycle, current_period_start, current_period_end, submissions_used, provider_ref)
       VALUES ($1, $2, 'active', $3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + ($4 || ' days')::interval, 0, $5)
       RETURNING *`,
      [req.user.id, pkg.id, billing_cycle, intervalDays, provider_ref]
    );

    const subscription = await getActiveSubscription(req.user.id);
    res.status(201).json({ subscription: subscription || rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
