require('dotenv').config();
const { Worker } = require('bullmq');
const pool = require('../config/db');
const { submitPost } = require('../services/playwright');

const connection = {
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: Number(process.env.REDIS_PORT || 6379),
  password: process.env.REDIS_PASSWORD || undefined
};

const concurrency = Number(process.env.MAX_CONCURRENT_JOBS || 2);

const worker = new Worker(
  'rankflow-submissions',
  async (job) => {
    const { logId, postId, siteId } = job.data;

    await pool.query(
      `UPDATE submission_logs
       SET status = 'processing', error_message = NULL, attempts_used = attempts_used + 1
       WHERE id = $1`,
      [logId]
    );

    const [siteRes, postRes] = await Promise.all([
      pool.query('SELECT * FROM sites WHERE id = $1', [siteId]),
      pool.query('SELECT * FROM posts WHERE id = $1', [postId])
    ]);

    const site = siteRes.rows[0];
    const post = postRes.rows[0];

    if (!site || !post) {
      await pool.query(
        `UPDATE submission_logs
         SET status = 'rejected', error_message = $1
         WHERE id = $2`,
        ['Missing site or post record', logId]
      );
      return { skipped: true };
    }

    const result = await submitPost(site, post);

    if (result.success) {
      if (result.sessionRefreshed) {
        await pool.query(`UPDATE sites SET session_status = 'connected' WHERE id = $1`, [siteId]);
      }
      await pool.query(
        `UPDATE submission_logs
         SET status = 'approved',
             live_url = $1,
             error_message = NULL,
             submitted_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [result.liveUrl || null, logId]
      );
      return { logId, liveUrl: result.liveUrl };
    }

    const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts || 1);
    const nextStatus = isFinalAttempt ? 'rejected' : 'pending';

    await pool.query(
      `UPDATE submission_logs
       SET status = $1, error_message = $2
       WHERE id = $3`,
      [nextStatus, result.error || 'Submission failed', logId]
    );

    throw new Error(result.error || 'Submission failed');
  },
  { connection, concurrency }
);

worker.on('completed', (job, returnValue) => {
  console.log(`[rankflow-worker] Job ${job.id} completed:`, returnValue);
});

worker.on('failed', (job, err) => {
  console.error(`[rankflow-worker] Job ${job?.id} failed:`, err.message);
});

worker.on('error', (err) => {
  console.error('[rankflow-worker] Worker error:', err);
});

async function shutdown(signal) {
  console.log(`[rankflow-worker] Received ${signal}, closing worker...`);
  await worker.close();
  await pool.end();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
