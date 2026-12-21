const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { encrypt } = require('../utils/crypto');
const { connectAndSaveSession } = require('../services/playwright');
const { requireAuth } = require('../middleware/auth');
const { requireActiveSubscription } = require('../middleware/subscription');

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { category, active } = req.query;
    const conditions = ['owner_user_id = $1'];
    const values = [req.user.id];

    if (category) {
      values.push(category);
      conditions.push(`category = $${values.length}`);
    }
    if (active !== undefined) {
      values.push(active === 'true');
      conditions.push(`is_active = $${values.length}`);
    }

    const { rows } = await pool.query(
      `SELECT id, name, category, da_score, mode, login_url, submit_url,
              username, selectors, session_status, is_active, created_at
       FROM sites
       WHERE ${conditions.join(' AND ')}
       ORDER BY da_score DESC, id DESC`,
      values
    );

    res.json({ sites: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireActiveSubscription, async (req, res, next) => {
  try {
    const {
      name,
      category,
      da_score = 0,
      mode = 'playwright',
      login_url,
      submit_url,
      username,
      password,
      selectors = {}
    } = req.body;

    if (!name || !category || !submit_url) {
      return res.status(400).json({ error: 'name, category, and submit_url are required.' });
    }

    if (mode === 'playwright' && !req.subscription.allow_playwright) {
      return res.status(403).json({
        error: `Playwright automation is not included in the ${req.subscription.package_name} plan.`
      });
    }

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS total FROM sites WHERE owner_user_id = $1',
      [req.user.id]
    );
    if (countRes.rows[0].total >= req.subscription.max_sites) {
      return res.status(403).json({
        error: `Website limit reached (${req.subscription.max_sites}) for your ${req.subscription.package_name} plan.`
      });
    }

    const passwordEncrypted = password ? encrypt(password) : null;

    const { rows } = await pool.query(
      `INSERT INTO sites
        (owner_user_id, name, category, da_score, mode, login_url, submit_url, username, password_encrypted, selectors)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
       RETURNING id, name, category, da_score, mode, login_url, submit_url, username, selectors, session_status, is_active`,
      [
        req.user.id,
        name.trim(),
        category,
        Number(da_score) || 0,
        mode,
        login_url ? login_url.trim() : null,
        submit_url.trim(),
        username ? username.trim() : null,
        passwordEncrypted,
        JSON.stringify(selectors)
      ]
    );

    res.status(201).json({ site: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/connect', requireAuth, requireActiveSubscription, async (req, res, next) => {
  try {
    const siteId = Number(req.params.id);
    const { rows } = await pool.query(
      'SELECT * FROM sites WHERE id = $1 AND owner_user_id = $2',
      [siteId, req.user.id]
    );
    const site = rows[0];

    if (!site) return res.status(404).json({ error: 'Site not found for your account.' });
    if (!site.login_url || !site.username || !site.password_encrypted) {
      return res.status(400).json({ error: 'Login URL, username, and password are required to connect.' });
    }

    const result = await connectAndSaveSession(site);

    await pool.query(
      `UPDATE sites
       SET session_status = $1, session_path = COALESCE($2, session_path)
       WHERE id = $3 AND owner_user_id = $4`,
      [result.status, result.sessionPath || null, siteId, req.user.id]
    );

    res.json({ site_id: siteId, ...result });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/toggle', requireAuth, async (req, res, next) => {
  try {
    const siteId = Number(req.params.id);
    const { is_active } = req.body;
    const { rows } = await pool.query(
      `UPDATE sites
       SET is_active = $1
       WHERE id = $2 AND owner_user_id = $3
       RETURNING id, name, category, is_active`,
      [Boolean(is_active), siteId, req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Site not found for your account.' });
    res.json({ site: rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
