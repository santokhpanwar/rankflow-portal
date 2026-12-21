require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const pool = require('./config/db');

const app = express();
const PORT = Number(process.env.PORT || 4050);
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '../uploads');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin not allowed by CORS: ${origin}`));
    },
    credentials: true
  })
);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'rankflow-api', db: 'connected', uptime_sec: Math.floor(process.uptime()) });
  } catch (err) {
    res.status(503).json({ status: 'degraded', service: 'rankflow-api', db: 'disconnected', error: err.message });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/packages', require('./routes/packages'));
app.use('/api/clients', require('./routes/clients'));
app.use('/api/sites', require('./routes/sites'));
app.use('/api/posts', require('./routes/posts'));
app.use('/api/submissions', require('./routes/submissions'));
app.use('/api/uploads', require('./routes/uploads'));

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('[rankflow-api] Error:', err);
  const statusCode = err.statusCode || (err.message?.startsWith('Origin not allowed') ? 403 : 500);
  res.status(statusCode).json({ error: err.message || 'Internal server error' });
});

const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`[rankflow-api] Listening on http://127.0.0.1:${PORT}`);
});

async function shutdown(signal) {
  console.log(`[rankflow-api] Received ${signal}, shutting down...`);
  server.close(async () => {
    try { await pool.end(); } catch {}
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
