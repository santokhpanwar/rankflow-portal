const pool = require('../config/db');

async function getActiveSubscription(userId) {
  const { rows } = await pool.query(
    `SELECT s.*, p.code AS package_code, p.name AS package_name,
            p.max_clients, p.max_sites, p.monthly_submission_quota, p.allow_playwright
     FROM subscriptions s
     JOIN packages p ON p.id = s.package_id
     WHERE s.user_id = $1
       AND s.status = 'active'
       AND s.current_period_end > CURRENT_TIMESTAMP
     ORDER BY s.id DESC
     LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

async function requireActiveSubscription(req, res, next) {
  try {
    const sub = await getActiveSubscription(req.user.id);
    if (!sub) {
      return res.status(402).json({ error: 'Active subscription package required.' });
    }
    req.subscription = sub;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { getActiveSubscription, requireActiveSubscription };
