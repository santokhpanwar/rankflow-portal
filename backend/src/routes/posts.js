const express = require('express');
const router = express.Router();
const cheerio = require('cheerio');
const { Queue } = require('bullmq');
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');

const postQueue = new Queue('rankflow-submissions', {
  connection: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT || 6379),
    password: process.env.REDIS_PASSWORD || undefined
  }
});

router.post('/fetch-meta', requireAuth, async (req, res, next) => {
  try {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'Blog URL is required.' });

    let parsedUrl;
    try {
      parsedUrl = new URL(url.trim());
    } catch {
      return res.status(400).json({ error: 'Invalid Blog URL format.' });
    }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return res.status(400).json({ error: 'Only HTTP and HTTPS URLs are supported.' });
    }

    const response = await fetch(parsedUrl.toString(), {
      headers: { 'User-Agent': 'RankFlowBot/1.0 (+https://rankflow.yourdomain.com)' },
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      return res.status(400).json({ error: `Failed to fetch URL (HTTP ${response.status}).` });
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    const title = $('meta[property="og:title"]').attr('content') || $('title').text().trim() || '';
    const description = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '';
    const keywords = $('meta[name="keywords"]').attr('content') || '';
    const image = $('meta[property="og:image"]').attr('content') || '';

    res.json({ url: parsedUrl.toString(), title, description, keywords, image });
  } catch (err) {
    next(err);
  }
});

router.post('/auto-post', requireAuth, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const {
      client_id,
      source_url = null,
      title,
      description = '',
      keywords = '',
      asset_url = null,
      site_ids = []
    } = req.body;

    const clientId = Number(client_id);
    if (!clientId) return res.status(400).json({ error: 'A valid client_id is required.' });
    if (!title || !String(title).trim()) return res.status(400).json({ error: 'Post title is required.' });
    if (!Array.isArray(site_ids) || site_ids.length === 0) {
      return res.status(400).json({ error: 'At least one site_id is required.' });
    }

    const normalizedSiteIds = Array.from(
      new Set(site_ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
    );
    if (normalizedSiteIds.length === 0) {
      return res.status(400).json({ error: 'Invalid site_ids list.' });
    }

    await client.query('BEGIN');

    const clientRes = await client.query(
      `SELECT id, company_name, status FROM clients WHERE id = $1 AND owner_user_id = $2`,
      [clientId, req.user.id]
    );
    const ownedClient = clientRes.rows[0];
    if (!ownedClient) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Client not found for your account.' });
    }
    if (ownedClient.status !== 'active') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Selected client is paused. Activate it before posting.' });
    }

    const sitesRes = await client.query(
      `SELECT id FROM sites WHERE owner_user_id = $1 AND is_active = TRUE AND id = ANY($2::int[])`,
      [req.user.id, normalizedSiteIds]
    );
    if (sitesRes.rows.length !== normalizedSiteIds.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'One or more selected websites are invalid, inactive, or not owned by your account.'
      });
    }

    const jobCount = normalizedSiteIds.length;
    const subRes = await client.query(
      `SELECT sub.id, sub.submissions_used, pkg.monthly_submission_quota, pkg.name AS package_name
       FROM subscriptions sub
       JOIN packages pkg ON pkg.id = sub.package_id
       WHERE sub.user_id = $1 AND sub.status = 'active' AND sub.current_period_end > CURRENT_TIMESTAMP
       ORDER BY sub.id DESC LIMIT 1 FOR UPDATE OF sub`,
      [req.user.id]
    );
    const activeSub = subRes.rows[0];
    if (!activeSub) {
      await client.query('ROLLBACK');
      return res.status(402).json({ error: 'Active subscription package required.' });
    }

    const quotaUpdateRes = await client.query(
      `UPDATE subscriptions
       SET submissions_used = submissions_used + $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND submissions_used + $1 <= $3
       RETURNING id, submissions_used`,
      [jobCount, activeSub.id, activeSub.monthly_submission_quota]
    );
    if (!quotaUpdateRes.rows[0]) {
      await client.query('ROLLBACK');
      const remaining = Math.max(0, activeSub.monthly_submission_quota - activeSub.submissions_used);
      return res.status(403).json({
        error: `Monthly submission quota exceeded. Requested ${jobCount}, remaining ${remaining}.`
      });
    }

    const postRes = await client.query(
      `INSERT INTO posts (owner_user_id, client_id, source_url, title, description, keywords, asset_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        req.user.id,
        clientId,
        source_url ? String(source_url).trim() : null,
        String(title).trim(),
        description ? String(description).trim() : '',
        keywords ? String(keywords).trim() : '',
        asset_url ? String(asset_url).trim() : null
      ]
    );
    const post = postRes.rows[0];

    const logInsertRes = await client.query(
      `INSERT INTO submission_logs (post_id, client_id, site_id, status)
       SELECT $1, $2, UNNEST($3::int[]), 'pending' RETURNING *`,
      [post.id, clientId, normalizedSiteIds]
    );
    const createdLogs = logInsertRes.rows;

    await client.query('COMMIT');

    await Promise.all(
      createdLogs.map((log) =>
        postQueue.add(
          'submit-post',
          {
            logId: log.id,
            postId: post.id,
            clientId: post.client_id,
            siteId: log.site_id,
            ownerUserId: req.user.id
          },
          { attempts: 2, backoff: { type: 'exponential', delay: 5000 } }
        )
      )
    );

    res.status(202).json({
      message: 'Auto-post jobs queued.',
      post_id: post.id,
      client_id: clientId,
      queued_count: createdLogs.length,
      submissions_used: quotaUpdateRes.rows[0].submissions_used,
      monthly_submission_quota: activeSub.monthly_submission_quota,
      logs: createdLogs
    });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
