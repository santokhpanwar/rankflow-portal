const express = require('express');
const router = express.Router();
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

const ALLOWED_STATUSES = ['pending', 'processing', 'approved', 'rejected'];

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildFilterClause(userId, query) {
  const { status, category, client_id, search } = query;
  const conditions = ['p.owner_user_id = $1'];
  const values = [userId];

  if (status && ALLOWED_STATUSES.includes(status)) {
    values.push(status);
    conditions.push(`sl.status = $${values.length}`);
  }
  if (category) {
    values.push(category);
    conditions.push(`s.category = $${values.length}`);
  }
  if (client_id) {
    values.push(Number(client_id));
    conditions.push(`sl.client_id = $${values.length}`);
  }
  if (search && search.trim()) {
    values.push(`%${search.trim()}%`);
    const idx = values.length;
    conditions.push(
      `(p.title ILIKE $${idx} OR p.source_url ILIKE $${idx} OR s.name ILIKE $${idx} OR sl.live_url ILIKE $${idx})`
    );
  }

  return { whereClause: `WHERE ${conditions.join(' AND ')}`, values };
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { limit = 100, offset = 0 } = req.query;
    const { whereClause, values } = buildFilterClause(req.user.id, req.query);

    const logValues = [...values];
    logValues.push(Math.min(Number(limit) || 100, 500));
    const limitIdx = logValues.length;
    logValues.push(Math.max(Number(offset) || 0, 0));
    const offsetIdx = logValues.length;

    const logsQuery = `
      SELECT sl.id, sl.post_id, sl.client_id, sl.site_id, sl.status, sl.live_url,
             sl.error_message, sl.submitted_at, p.source_url, p.title, p.keywords,
             s.name AS site_name, s.category, s.da_score, c.company_name AS client_name
      FROM submission_logs sl
      JOIN posts p ON p.id = sl.post_id
      JOIN sites s ON s.id = sl.site_id
      JOIN clients c ON c.id = sl.client_id
      ${whereClause}
      ORDER BY sl.id DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `;

    const summaryQuery = `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE sl.status = 'approved')::int AS approved,
        COUNT(*) FILTER (WHERE sl.status = 'pending')::int AS pending,
        COUNT(*) FILTER (WHERE sl.status = 'processing')::int AS processing,
        COUNT(*) FILTER (WHERE sl.status = 'rejected')::int AS rejected
      FROM submission_logs sl
      JOIN posts p ON p.id = sl.post_id
      JOIN sites s ON s.id = sl.site_id
      JOIN clients c ON c.id = sl.client_id
      ${whereClause}
    `;

    const [logsRes, summaryRes] = await Promise.all([
      pool.query(logsQuery, logValues),
      pool.query(summaryQuery, values)
    ]);

    res.json({ summary: summaryRes.rows[0], submissions: logsRes.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/export.csv', requireAuth, async (req, res, next) => {
  try {
    const { whereClause, values } = buildFilterClause(req.user.id, req.query);
    const { rows } = await pool.query(
      `SELECT sl.id, c.company_name AS client_name, s.name AS site_name, s.category,
              s.da_score, p.title, p.source_url, sl.status, sl.live_url, sl.error_message, sl.submitted_at
       FROM submission_logs sl
       JOIN posts p ON p.id = sl.post_id
       JOIN sites s ON s.id = sl.site_id
       JOIN clients c ON c.id = sl.client_id
       ${whereClause}
       ORDER BY sl.id DESC`,
      values
    );

    const headers = ['ID', 'Client', 'Site Name', 'Category', 'DA', 'Post Title', 'Source URL', 'Status', 'Live URL', 'Error', 'Submitted At'];
    const lines = [
      headers.map(csvEscape).join(','),
      ...rows.map((r) => [
        r.id, r.client_name, r.site_name, r.category, r.da_score, r.title,
        r.source_url, r.status, r.live_url, r.error_message,
        r.submitted_at ? new Date(r.submitted_at).toISOString() : ''
      ].map(csvEscape).join(','))
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rankflow-submissions.csv"');
    res.send(lines.join('\r\n'));
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { status, live_url } = req.body;
    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }

    const { rows } = await pool.query(
      `UPDATE submission_logs sl
       SET status = $1, live_url = COALESCE($2, sl.live_url),
           submitted_at = CASE WHEN $1 = 'approved' THEN CURRENT_TIMESTAMP ELSE sl.submitted_at END
       FROM posts p
       WHERE sl.post_id = p.id AND sl.id = $3 AND p.owner_user_id = $4
       RETURNING sl.*`,
      [status, live_url || null, id, req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Submission log not found for your account.' });
    res.json({ submission: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/retry', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { rows } = await pool.query(
      `UPDATE submission_logs sl SET status = 'pending', error_message = NULL
       FROM posts p
       WHERE sl.post_id = p.id AND sl.id = $1 AND p.owner_user_id = $2
       RETURNING sl.id, sl.post_id, sl.client_id, sl.site_id, sl.status`,
      [id, req.user.id]
    );
    const log = rows[0];
    if (!log) return res.status(404).json({ error: 'Submission log not found for your account.' });

    await postQueue.add(
      'submit-post',
      { logId: log.id, postId: log.post_id, clientId: log.client_id, siteId: log.site_id, ownerUserId: req.user.id },
      { attempts: 2, backoff: { type: 'exponential', delay: 5000 } }
    );
    res.json({ message: 'Submission re-queued.', submission: log });
  } catch (err) {
    next(err);
  }
});

router.post('/retry-failed', requireAuth, async (req, res, next) => {
  try {
    const { category, client_id } = req.body || {};
    const conditions = [`p.owner_user_id = $1`, `sl.status = 'rejected'`];
    const values = [req.user.id];

    if (category) { values.push(category); conditions.push(`s.category = $${values.length}`); }
    if (client_id) { values.push(Number(client_id)); conditions.push(`sl.client_id = $${values.length}`); }

    const { rows } = await pool.query(
      `UPDATE submission_logs sl SET status = 'pending', error_message = NULL
       FROM posts p, sites s
       WHERE sl.post_id = p.id AND sl.site_id = s.id AND ${conditions.join(' AND ')}
       RETURNING sl.id, sl.post_id, sl.client_id, sl.site_id`,
      values
    );

    await Promise.all(
      rows.map((log) =>
        postQueue.add(
          'submit-post',
          { logId: log.id, postId: log.post_id, clientId: log.client_id, siteId: log.site_id, ownerUserId: req.user.id },
          { attempts: 2, backoff: { type: 'exponential', delay: 5000 } }
        )
      )
    );
    res.json({ message: 'Failed submissions re-queued.', retried_count: rows.length });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
