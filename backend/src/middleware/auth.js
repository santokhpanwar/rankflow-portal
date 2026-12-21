const crypto = require('crypto');
const pool = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function signToken(payload, expiresInSec = 60 * 60 * 24 * 7) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(
    JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + expiresInSec })
  );
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  const parts = (token || '').split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  if (sig !== expected) return null;
  const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
  return decoded;
}

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = verifyToken(token);
    if (!claims?.userId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const { rows } = await pool.query(
      'SELECT id, full_name, email, role FROM users WHERE id = $1',
      [claims.userId]
    );
    if (!rows[0]) {
      return res.status(401).json({ error: 'User account not found.' });
    }

    req.user = rows[0];
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { signToken, requireAuth };
