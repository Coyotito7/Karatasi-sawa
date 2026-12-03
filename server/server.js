/**
 * server.js - Karatasi Sawa web server (Express 5).
 *   - Serves the static front end from /public
 *   - Exposes a JSON API under /api
 *
 * Public API
 *   GET  /api/health
 *   GET  /api/categories
 *   GET  /api/services?q=passport&category=Immigration
 *   GET  /api/services/:id
 *   POST /api/contact              { name, email, subject, message }
 *
 * Admin API (needs ADMIN_TOKEN env var, sent as "Authorization: Bearer <token>")
 *   POST   /api/services
 *   PUT    /api/services/:id
 *   DELETE /api/services/:id
 *   GET    /api/messages?limit=50&offset=0
 */
'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const store = require('./db');
const { ensureSeeded } = require('./seed');
const { validateContact, validateService, ID_RE } = require('./validate');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const seeded = ensureSeeded();
if (seeded) console.log(`Seeded database with ${seeded} services.`);

const app = express();
app.disable('x-powered-by');
// Set TRUST_PROXY=1 when deployed behind a reverse proxy (Render, Railway, Nginx...)
// so rate limiting sees each visitor's real IP.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

/* ---------- security headers ---------- */
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", 'https://fonts.googleapis.com'],
        'font-src': ['https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:'],
        'connect-src': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
        // helmet adds this by default; it breaks plain-http localhost in some browsers
        'upgrade-insecure-requests': null,
      },
    },
  })
);

app.use(express.json({ limit: '20kb' }));

/* ---------- rate limits ---------- */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many messages sent. Please try again in a few minutes.' },
});
app.use('/api', apiLimiter);

/* ---------- admin auth ---------- */
function requireAdmin(req, res, next) {
  if (!ADMIN_TOKEN) {
    return res.status(503).json({ error: 'Admin API is disabled. Set the ADMIN_TOKEN environment variable.' });
  }
  const header = req.get('authorization') || '';
  const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';
  // constant-time comparison: hash both sides so lengths always match
  const a = crypto.createHash('sha256').update(supplied).digest();
  const b = crypto.createHash('sha256').update(ADMIN_TOKEN).digest();
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Unauthorised.' });
  next();
}

/* ---------- public routes ---------- */
const api = express.Router();

api.get('/health', (req, res) => {
  res.json({ status: 'ok', services: store.countServices() });
});

api.get('/categories', (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(store.listCategories());
});

api.get('/services', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().slice(0, 60) : '';
  res.set('Cache-Control', 'public, max-age=60');
  res.json(store.listServices({ q, category }));
});

api.get('/services/:id', (req, res) => {
  const service = ID_RE.test(req.params.id) ? store.getService(req.params.id) : null;
  if (!service) return res.status(404).json({ error: 'Service not found.' });
  res.set('Cache-Control', 'public, max-age=60');
  res.json(service);
});

api.post('/contact', contactLimiter, (req, res) => {
  // Honeypot: real visitors never see or fill the hidden "website" field.
  // Bots do. Pretend it worked so they do not retry.
  if (typeof req.body?.website === 'string' && req.body.website.trim() !== '') {
    return res.status(201).json({ ok: true });
  }
  const { value, errors } = validateContact(req.body);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please fix the highlighted fields.', fields: errors });
  const id = store.saveMessage(value);
  res.status(201).json({ ok: true, id });
});

/* ---------- admin routes ---------- */
api.post('/services', requireAdmin, (req, res) => {
  const { value, errors } = validateService(req.body);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Invalid service.', fields: errors });
  if (store.getService(value.id)) return res.status(409).json({ error: `A service with id "${value.id}" already exists.` });
  res.status(201).json(store.createService(value));
});

api.put('/services/:id', requireAdmin, (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Service not found.' });
  const { value, errors } = validateService(req.body, { requireId: false });
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Invalid service.', fields: errors });
  const updated = store.updateService(req.params.id, value);
  if (!updated) return res.status(404).json({ error: 'Service not found.' });
  res.json(updated);
});

api.delete('/services/:id', requireAdmin, (req, res) => {
  if (!ID_RE.test(req.params.id) || !store.deleteService(req.params.id)) {
    return res.status(404).json({ error: 'Service not found.' });
  }
  res.status(204).end();
});

api.get('/messages', requireAdmin, (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  res.json(store.listMessages(limit, offset));
});

app.use('/api', api);
// Anything else under /api is a JSON 404, not an HTML page
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

/* ---------- static front end ---------- */
app.use(express.static(PUBLIC_DIR, { extensions: ['html'], maxAge: '5m' }));

app.use((req, res) => {
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
});

/* ---------- error handler ---------- */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Karatasi Sawa running at http://localhost:${PORT}`);
    if (!ADMIN_TOKEN) console.log('Admin API disabled (set ADMIN_TOKEN to enable it).');
  });
}

module.exports = app;
