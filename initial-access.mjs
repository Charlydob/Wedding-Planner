import { DatabaseSync } from 'node:sqlite';

const [fingerprint] = process.argv.slice(2);
if (!/^[a-f0-9]{64}$/.test(fingerprint ?? '')) throw new Error('Indica la huella SHA-256, sin incluir el enlace ni el código privado.');
process.umask(0o077);
const db = new DatabaseSync(process.env.DB_PATH ?? 'data/wedding.sqlite');
try {
  db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');
  if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) throw new Error('Ya existe una cuenta. El acceso inicial está cerrado.');
  const expires = Date.now() + 86400000;
  db.prepare('INSERT INTO initial_access VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET hash=excluded.hash, expires=excluded.expires').run(fingerprint,expires);
  db.exec('COMMIT');
  console.log('Invitación inicial emitida. Caduca: '+new Date(expires).toISOString());
} finally {
  db.close();
}
