/**
 * db.js - SQLite data layer.
 * All SQL lives here so routes stay readable. List-type fields (what_to_carry,
 * pro_tips, keywords) are stored as JSON text and parsed on the way out.
 */
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'karatasi.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS services (
    id             TEXT PRIMARY KEY,
    title          TEXT NOT NULL,
    category       TEXT NOT NULL,
    summary        TEXT NOT NULL DEFAULT '',
    keywords       TEXT NOT NULL DEFAULT '[]',
    what_to_carry  TEXT NOT NULL DEFAULT '[]',
    what_to_pay    TEXT NOT NULL,
    cost           TEXT NOT NULL DEFAULT '',
    where_to_go    TEXT NOT NULL,
    pro_tips       TEXT NOT NULL DEFAULT '[]',
    official_link  TEXT NOT NULL DEFAULT '',
    last_verified  TEXT,
    created_at     TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_services_category ON services(category);

  CREATE TABLE IF NOT EXISTS messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL,
    subject     TEXT NOT NULL,
    message     TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

/* ---------- helpers ---------- */

const LIST_FIELDS = ['keywords', 'what_to_carry', 'pro_tips'];

/** Turn a DB row into the public JSON shape (parse JSON list columns). */
function fromRow(row) {
  if (!row) return null;
  const out = { ...row };
  for (const f of LIST_FIELDS) out[f] = JSON.parse(row[f] || '[]');
  return out;
}

/** Small card shape used by list endpoints (no heavy fields). */
function toCard(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    summary: row.summary,
    cost: row.cost,
  };
}

/* ---------- services ---------- */

const stmts = {
  all: db.prepare('SELECT * FROM services ORDER BY category, title'),
  byId: db.prepare('SELECT * FROM services WHERE id = ?'),
  count: db.prepare('SELECT COUNT(*) AS n FROM services'),
  categories: db.prepare(
    'SELECT category AS name, COUNT(*) AS count FROM services GROUP BY category ORDER BY category'
  ),
  insert: db.prepare(`
    INSERT INTO services
      (id, title, category, summary, keywords, what_to_carry, what_to_pay, cost, where_to_go, pro_tips, official_link, last_verified)
    VALUES
      (@id, @title, @category, @summary, @keywords, @what_to_carry, @what_to_pay, @cost, @where_to_go, @pro_tips, @official_link, @last_verified)
  `),
  update: db.prepare(`
    UPDATE services SET
      title=@title, category=@category, summary=@summary, keywords=@keywords,
      what_to_carry=@what_to_carry, what_to_pay=@what_to_pay, cost=@cost,
      where_to_go=@where_to_go, pro_tips=@pro_tips, official_link=@official_link,
      last_verified=@last_verified, updated_at=datetime('now')
    WHERE id=@id
  `),
  remove: db.prepare('DELETE FROM services WHERE id = ?'),
  clear: db.prepare('DELETE FROM services'),
};

/** Serialise a validated service object for storage. */
function toParams(s) {
  return {
    id: s.id,
    title: s.title,
    category: s.category,
    summary: s.summary || '',
    keywords: JSON.stringify(s.keywords || []),
    what_to_carry: JSON.stringify(s.what_to_carry || []),
    what_to_pay: s.what_to_pay,
    cost: s.cost || '',
    where_to_go: s.where_to_go,
    pro_tips: JSON.stringify(s.pro_tips || []),
    official_link: s.official_link || '',
    last_verified: s.last_verified || null,
  };
}

/** Split text into lowercase words (letters and digits only). */
const words = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) || []);

/**
 * Search/filter services. Every typed word must be the START of a word in the
 * title, category, summary, id or keywords, so "car" finds "car" and "vehicle
 * ... car" but not "id card". Services whose title matches rank first.
 * The table is small (tens to hundreds of rows), so filtering in JS keeps the
 * matching rules simple and avoids SQL LIKE edge cases.
 */
function listServices({ q = '', category = '' } = {}) {
  const typed = words(q).slice(0, 6);
  let rows = category
    ? db.prepare('SELECT * FROM services WHERE LOWER(category) = LOWER(?) ORDER BY category, title').all(category)
    : stmts.all.all();

  if (typed.length) {
    const scored = [];
    for (const r of rows) {
      const titleWords = words(r.title);
      const allWords = titleWords.concat(
        words(r.category),
        words(r.summary),
        words(r.id),
        words(JSON.parse(r.keywords || '[]').join(' '))
      );
      const hit = typed.every((t) => allWords.some((w) => w.startsWith(t)));
      if (hit) {
        const inTitle = typed.every((t) => titleWords.some((w) => w.startsWith(t)));
        scored.push({ r, score: inTitle ? 0 : 1 });
      }
    }
    // Array.prototype.sort is stable, so category/title order is kept within a score
    rows = scored.sort((a, b) => a.score - b.score).map((x) => x.r);
  }
  return rows.map(toCard);
}

const getService = (id) => fromRow(stmts.byId.get(id));
const listCategories = () => stmts.categories.all();
const countServices = () => stmts.count.get().n;

function createService(s) {
  stmts.insert.run(toParams(s));
  return getService(s.id);
}

function updateService(id, s) {
  const info = stmts.update.run({ ...toParams({ ...s, id }) });
  return info.changes ? getService(id) : null;
}

const deleteService = (id) => stmts.remove.run(id).changes > 0;

/** Replace every service in one transaction (used by the seed script). */
const replaceAll = db.transaction((list) => {
  stmts.clear.run();
  for (const s of list) stmts.insert.run(toParams(s));
});

/* ---------- messages ---------- */

const msgStmts = {
  insert: db.prepare(
    'INSERT INTO messages (name, email, subject, message) VALUES (@name, @email, @subject, @message)'
  ),
  list: db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT ? OFFSET ?'),
};

function saveMessage(m) {
  return msgStmts.insert.run(m).lastInsertRowid;
}
const listMessages = (limit = 50, offset = 0) => msgStmts.list.all(limit, offset);

module.exports = {
  db,
  listServices,
  getService,
  listCategories,
  countServices,
  createService,
  updateService,
  deleteService,
  replaceAll,
  saveMessage,
  listMessages,
};
