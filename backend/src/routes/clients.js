const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { requireActiveSubscription } = require('../middleware/subscription');

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.*,
              COUNT(sl.id)::int AS total_submissions,
              COUNT(sl.id) FILTER (WHERE sl.status = 'approved')::int AS live_submissions
       FROM clients c
       LEFT JOIN submission_logs sl ON sl.client_id = c.id
       WHERE c.owner_user_id = $1
       GROUP BY c.id
       ORDER BY c.id DESC`,
      [req.user.id]
    );
    res.json({ clients: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireActiveSubscription, async (req, res, next) => {
  try {
    const { company_name, contact_name, contact_email, website_url, monthly_target = 100 } = req.body;
    if (!company_name || !website_url) {
      return res.status(400).json({ error: 'Company name and website URL are required.' });
    }

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS total FROM clients WHERE owner_user_id = $1',
      [req.user.id]
    );
    if (countRes.rows[0].total >= req.subscription.max_clients) {
      return res.status(403).json({
        error: `Client limit reached (${req.subscription.max_clients}) for ${req.subscription.package_name} plan.`
      });
    }

    const { rows } = await pool.query(
      `INSERT INTO clients (owner_user_id, company_name, contact_name, contact_email, website_url, monthly_target)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [
        req.user.id,
        company_name.trim(),
        contact_name || null,
        contact_email || null,
        website_url.trim(),
        Number(monthly_target) || 100
      ]
    );
    res.status(201).json({ client: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { status, monthly_target } = req.body;
    const { rows } = await pool.query(
      `UPDATE clients
       SET status = COALESCE($1, status),
           monthly_target = COALESCE($2, monthly_target)
       WHERE id = $3 AND owner_user_id = $4
       RETURNING *`,
      [status || null, monthly_target ? Number(monthly_target) : null, id, req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Client not found.' });
    res.json({ client: rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
