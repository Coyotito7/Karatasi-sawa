/**
 * seed.js - load server/data/services.json into the database.
 *   node server/seed.js           seeds only if the services table is empty
 *   node server/seed.js --reset   replaces ALL services with the file contents
 * server.js also calls ensureSeeded() on start-up, so the first run just works.
 */
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const store = require('./db');
const { validateService } = require('./validate');

const SEED_FILE = path.join(__dirname, 'data', 'services.json');

function loadSeed() {
  const raw = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  return raw.map((item) => {
    const { value, errors } = validateService(item);
    if (Object.keys(errors).length) {
      throw new Error(`Invalid seed entry "${item.id}": ${JSON.stringify(errors)}`);
    }
    return value;
  });
}

function ensureSeeded() {
  if (store.countServices() > 0) return 0;
  const list = loadSeed();
  store.replaceAll(list);
  return list.length;
}

module.exports = { ensureSeeded, loadSeed };

if (require.main === module) {
  if (process.argv.includes('--reset')) {
    const list = loadSeed();
    store.replaceAll(list);
    console.log(`Reset: ${list.length} services loaded.`);
  } else {
    const n = ensureSeeded();
    console.log(n ? `Seeded ${n} services.` : 'Database already has services. Use --reset to replace them.');
  }
}
